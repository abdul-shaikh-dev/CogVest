/**
 * Reads the holdings from a CDSL consolidated account statement's text (#952,
 * docs/design/depository-statement-check-contract.md). Only the two holdings
 * tables are read: demat holdings and mutual fund units held with the fund
 * house. Summary pages, account details, transactions and notes are skipped,
 * so names, addresses, PAN and account numbers never leave this function.
 *
 * The layout is the one the phone's PDF reader gives (#968): text sorted by
 * position, so a wrapped cell's lines sit above and below the row's numbers,
 * and the Hindi translation is interleaved with the English. Everything keys
 * on English headings and on line shape. Each table is checked against the
 * statement's own total, so a misread row fails the whole read instead of
 * giving a wrong check. Pure: no I/O.
 */

export type StatementHolding = {
  isin: string;
  name: string;
  quantity: number;
  /** Price or NAV per unit as the statement gives it; null when absent. */
  price: number | null;
  value: number | null;
};

export type CdslStatement = {
  /** The "as on" date of the holdings, YYYY-MM-DD. */
  asOf: string;
  demat: StatementHolding[];
  funds: StatementHolding[];
};

export type CdslUnsupportedReason = "notCdsl" | "noHoldings" | "datesDisagree" | "unreadable";

export type CdslParseResult =
  | { status: "ok"; statement: CdslStatement }
  | { status: "unsupported"; reason: CdslUnsupportedReason };

class Unreadable extends Error {}

const isinAtStart = /^(IN[A-Z0-9]{10})\b\s*(.*)$/u;
const isinInside = /\b(IN[A-Z0-9]{10})\b/u;
const amount = String.raw`-?\d[\d,]*(?:\.\d+)?`;
const nil = String.raw`(?:--|${amount})`;
/** Current, frozen, pledge, pledge setup and free balances, price, value. */
const dematNumbers = new RegExp(
  String.raw`(?:^|\s)(${amount})\s+(${nil})\s+(${nil})\s+(${nil})\s+(${amount})\s+(${amount})\s+(${amount})\s*$`,
  "u",
);
const holdingHeading = /HOLDING STATEMENT AS ON\s+(\d{2})-(\d{2})-(\d{4})/u;
/** The demat table's column heading; the transactions table's differs. */
const dematColumns = /^ISIN Security\s+Current/u;
/** The last line of the demat column headings. */
const dematColumnsEnd = /\bValue(?:\s*\(`\))?$/u;
const portfolioValue = /^Portfolio Value\b\D*?(\d[\d,]*\.\d{2})\s+as on\s+(\d{2})-(\d{2})-(\d{4})/u;
const fundHeading = /MUTUAL FUND UNITS HELD AS ON\s+(\d{2})-(\d{2})-(\d{4})/u;
const fundTotal = /^Grand Total\s+(\d[\d,]*\.\d{2})\s+(\d[\d,]*\.\d{2})/u;
const pageBreak = /^Page \d+ of \d+$/u;
/** A scheme row starts with its code and a hyphen, as in "ABCD - Some Fund". */
const schemeStart = /^[A-Z0-9]{2,12}\s+-\s+/u;
/** The plan column, then the row's first numbers. */
const planColumn = /^(.*?)\b(?:DIRECT|REGULAR)\s+(\d.*)$/u;
const numberToken = /^\d[\d,]*(?:\.\d*)?$/u;

function number(text: string) {
  return Number(text.replace(/,/gu, ""));
}

function paise(value: number) {
  return Math.round(value * 100);
}

function isoDate(match: RegExpExecArray, from = 1) {
  return `${match[from + 2]}-${match[from + 1]}-${match[from]}`;
}

/**
 * Keeps the English text. The Hindi translation shares lines with it, often
 * run together, so other scripts are dropped character by character.
 */
function englishLines(text: string) {
  return text
    .replace(/­/gu, "")
    .split(/\r?\n/u)
    .map((line) => line.replace(/[^\x20-\x7e]+/gu, " ").replace(/\s+/gu, " ").trim())
    .filter((line) => line.length > 0);
}

/**
 * The security's name: the text before "#" or before the share class. Fund
 * units in demat read "fund house # fund house MF-scheme", so they take the
 * scheme after the "#".
 */
function securityName(isin: string, parts: readonly string[]) {
  const joined = parts.join(" ").replace(/\s+/gu, " ").trim();
  const hash = joined.indexOf("#");
  if (isin.startsWith("INF") && hash >= 0) {
    const scheme = joined.slice(hash + 1).replace(/^.*?\bMF\s*-\s*/u, "").trim();
    if (scheme) return scheme;
  }
  const shareClass = /\s*-?\s*EQUITY SHARES\b/u.exec(joined);
  const end = hash >= 0 ? hash : shareClass?.index ?? joined.length;
  return joined.slice(0, end).replace(/[\s-]+$/u, "").trim() || joined;
}

function checkTotal(holdings: readonly StatementHolding[], total: string) {
  const sum = holdings.reduce((paid, holding) => paid + paise(holding.value ?? 0), 0);
  // Each value is rounded to the paisa on the statement.
  if (Math.abs(sum - paise(number(total))) > holdings.length) throw new Unreadable();
}

/**
 * Demat tables. A wrapped security cell is centred on its row, so the lines
 * between two rows are the end of the last cell and the start of the next.
 * The cell has as many lines below the numbers as above its ISIN, which
 * splits them.
 */
function readDemat(lines: readonly string[], dates: Set<string>) {
  const holdings: StatementHolding[] = [];
  let mode: "out" | "columns" | "rows" = "out";
  let section: StatementHolding[] = [];
  let gap: string[] = [];
  let lastLinesAbove = 0;
  let current: { isin: string; parts: string[]; linesAbove: number } | null = null;
  let last: { holding: StatementHolding; parts: string[] } | null = null;
  /** The last row's cell lines below its numbers end its name. */
  const closeLast = () => {
    if (!last) return;
    const below = gap.slice(0, Math.min(lastLinesAbove, gap.length));
    if (below.length > 0) last.holding.name = securityName(last.holding.isin, [...last.parts, ...below]);
    last = null;
  };

  for (const line of lines) {
    if (dematColumns.test(line) || holdingHeading.test(line)) {
      if (mode === "out") section = [];
      const heading = holdingHeading.exec(line);
      if (heading) dates.add(isoDate(heading));
      mode = dematColumnsEnd.test(line) ? "rows" : "columns";
      gap = [];
      lastLinesAbove = 0;
      current = null;
      continue;
    }
    if (mode === "out") continue;
    const total = portfolioValue.exec(line);
    if (total) {
      if (current) throw new Unreadable();
      closeLast();
      checkTotal(section, total[1]);
      dates.add(isoDate(total, 2));
      holdings.push(...section);
      mode = "out";
      continue;
    }
    if (pageBreak.test(line)) {
      if (current) throw new Unreadable();
      closeLast();
      mode = "columns";
      gap = [];
      lastLinesAbove = 0;
      continue;
    }
    if (mode === "columns") {
      if (dematColumnsEnd.test(line)) mode = "rows";
      continue;
    }
    const isin = isinAtStart.exec(line);
    let rest = line;
    if (isin) {
      if (current) throw new Unreadable();
      closeLast();
      const above = gap.slice(Math.min(lastLinesAbove, gap.length));
      current = { isin: isin[1], linesAbove: above.length, parts: above };
      rest = isin[2];
      gap = [];
    }
    const numbers = dematNumbers.exec(rest);
    if (numbers && !current) throw new Unreadable();
    if (!current) {
      gap.push(line);
      continue;
    }
    if (!numbers) {
      if (rest) current.parts.push(rest);
      continue;
    }
    const before = rest.slice(0, numbers.index).trim();
    if (before) current.parts.push(before);
    const holding = {
      isin: current.isin,
      name: securityName(current.isin, current.parts),
      price: number(numbers[6]),
      quantity: number(numbers[1]),
      value: number(numbers[7]),
    };
    section.push(holding);
    last = { holding, parts: current.parts };
    lastLinesAbove = current.linesAbove;
    current = null;
  }
  if (mode !== "out" || current) throw new Unreadable();
  return holdings;
}

/**
 * Units, NAV, amount invested and value. When a row's numbers wrap, the
 * plan line holds the first ones and the ISIN line the rest, and one number
 * can be cut between them. Units times NAV must give the value, which says
 * whether the two pieces join.
 */
function fundNumbers(first: readonly string[], rest: readonly string[]) {
  const candidates = [[...first, ...rest]];
  if (first.length > 0 && rest.length > 0) {
    candidates.push([...first.slice(0, -1), `${first.at(-1)}${rest[0]}`, ...rest.slice(1)]);
  }
  let best: { error: number; units: number; nav: number; value: number } | null = null;
  for (const tokens of candidates) {
    const four = tokens.slice(0, 4);
    if (four.length < 4 || !four.every((token) => numberToken.test(token))) continue;
    const [units, nav, , value] = four.map(number);
    if (!(units > 0 && nav > 0 && value > 0)) continue;
    const error = Math.abs(units * nav - value) / value;
    if (error <= 0.005 && (!best || error < best.error)) best = { error, nav, units, value };
  }
  if (!best) throw new Unreadable();
  return best;
}

function fundTokens(text: string) {
  return text.split(" ").filter((token) => token.length > 0);
}

function readFunds(lines: readonly string[], dates: Set<string>) {
  const holdings: StatementHolding[] = [];
  let inTable = false;
  let nameParts: string[] = [];
  let pending: { isin: string; parts: string[]; rest: string[] } | null = null;
  let last: { holding: StatementHolding; parts: string[] } | null = null;

  const finish = (parts: string[], isin: string, first: string[], rest: string[]) => {
    const { nav, units, value } = fundNumbers(first, rest);
    const holding: StatementHolding = { isin, name: fundName(parts), price: nav, quantity: units, value };
    holdings.push(holding);
    return { holding, parts };
  };

  for (const line of lines) {
    const heading = fundHeading.exec(line);
    if (heading) {
      inTable = true;
      dates.add(isoDate(heading));
      nameParts = [];
      pending = null;
      last = null;
      continue;
    }
    if (!inTable) continue;
    const total = fundTotal.exec(line);
    if (total) {
      if (pending) throw new Unreadable();
      checkTotal(holdings, total[2]);
      inTable = false;
      continue;
    }
    if (pageBreak.test(line)) {
      if (pending) throw new Unreadable();
      nameParts = [];
      last = null;
      continue;
    }
    const isin = isinInside.exec(line);
    if (isin) {
      if (pending) throw new Unreadable();
      const before = line.slice(0, isin.index).trim();
      const parts = schemeStart.test(before) ? [before] : [...nameParts, ...(before ? [before] : [])];
      // The folio, then "ARN-" when the ARN code wraps, then any numbers.
      const [, ...after] = fundTokens(line.slice(isin.index + isin[1].length));
      const plan = after.findIndex((token) => token === "DIRECT" || token === "REGULAR");
      if (plan >= 0) {
        last = finish(parts, isin[1], after.slice(plan + 1), []);
        nameParts = [];
      } else {
        pending = { isin: isin[1], parts, rest: after.filter((token) => !token.startsWith("ARN-")) };
      }
      continue;
    }
    if (pending) {
      const plan = planColumn.exec(line);
      if (!plan) throw new Unreadable();
      // The folio's wrapped end sits before the plan.
      const before = plan[1].trim().replace(/(?:^|\s)[\d/]+$/u, "").trim();
      const { isin: pendingIsin, parts, rest } = pending;
      last = finish(before ? [...parts, before] : parts, pendingIsin, fundTokens(plan[2]), rest);
      pending = null;
      nameParts = [];
      continue;
    }
    if (schemeStart.test(line)) {
      nameParts = [line];
      last = null;
    } else if (nameParts.length > 0) {
      nameParts.push(line);
    } else if (last) {
      // The end of the last scheme's name, below its numbers.
      last.parts.push(line);
      last.holding.name = fundName(last.parts);
    }
  }
  if (inTable || pending) throw new Unreadable();
  return holdings;
}

function fundName(parts: readonly string[]) {
  return parts.join(" ").replace(schemeStart, "").replace(/\s+/gu, " ").trim();
}

/** A CDSL statement names its CDSL demat account and carries a CAS ID. */
function isCdsl(text: string) {
  const depository = /Central Depository Services \(India\) Limited/u.test(text) || /\bCDSL Demat Account/u.test(text);
  const statement = /CONSOLIDATED ACCOUNT STATEMENT/u.test(text) || /\bCAS ID\s*:/u.test(text);
  return depository && statement;
}

export function parseCdslStatement(text: string): CdslParseResult {
  if (!isCdsl(text)) return { reason: "notCdsl", status: "unsupported" };
  const lines = englishLines(text);
  const dates = new Set<string>();
  let demat: StatementHolding[];
  let funds: StatementHolding[];
  try {
    demat = readDemat(lines, dates);
    funds = readFunds(lines, dates);
  } catch (error) {
    if (error instanceof Unreadable) return { reason: "unreadable", status: "unsupported" };
    throw error;
  }
  if (dates.size > 1) return { reason: "datesDisagree", status: "unsupported" };
  const [asOf] = [...dates];
  if (!asOf || (demat.length === 0 && funds.length === 0)) return { reason: "noHoldings", status: "unsupported" };
  return { statement: { asOf, demat, funds }, status: "ok" };
}
