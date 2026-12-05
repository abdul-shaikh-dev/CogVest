/**
 * Reads the holdings from a CDSL consolidated account statement's text (#952,
 * docs/design/depository-statement-check-contract.md). Only the two holdings
 * tables are read: demat holdings and mutual fund units held with the fund
 * house. Summary pages, account details, transactions and notes are skipped,
 * so names, addresses, PAN and account numbers never leave this function.
 *
 * The statement mixes English and Hindi text; everything here keys on the
 * English headings and on line shape. Pure: no I/O.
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

export type CdslParseResult =
  | { status: "ok"; statement: CdslStatement }
  | { status: "unsupported"; reason: "notCdsl" | "noHoldings" | "datesDisagree" };

const isinPattern = /\b(IN[A-Z0-9]{10})\b/u;
const amount = String.raw`-?\d[\d,]*(?:\.\d+)?`;
const nil = String.raw`(?:--|${amount})`;
/** Current, frozen, pledge, pledge setup and free balances, price, value. */
const dematNumbers = new RegExp(
  String.raw`(${amount})\s+(${nil})\s+(${nil})\s+(${nil})\s+(${amount})\s+(${amount})\s+(${amount})\s*$`,
  "u",
);
/** ISIN, folio, plan, then closing units, NAV, amount invested and value. */
const fundRow = new RegExp(
  String.raw`(IN[A-Z0-9]{10})\s+(\S+)\s+(DIRECT|REGULAR)\s+(${amount})\s+(${amount})\s+(${amount})\s+(${amount})`,
  "u",
);
const holdingHeading = /HOLDING STATEMENT AS ON\s+(\d{2})-(\d{2})-(\d{4})/u;
const fundHeading = /MUTUAL FUND UNITS HELD AS ON\s+(\d{2})-(\d{2})-(\d{4})/u;
const dematEnd = /^Portfolio Value\b/u;
/** A scheme row starts with its code and a hyphen, as in "ABCD - Some Fund". */
const schemeStart = /^[A-Z0-9]{2,12}\s+-\s+/u;

function number(text: string) {
  return Number(text.replace(/,/gu, ""));
}

function isoDate(match: RegExpExecArray) {
  return `${match[3]}-${match[2]}-${match[1]}`;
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

/** The security's name without the share-class text after "#". */
function securityName(parts: readonly string[]) {
  const joined = parts.join(" ").replace(/\s+/gu, " ").trim();
  return (joined.split("#")[0] ?? joined).trim() || joined;
}

function readDemat(lines: readonly string[]) {
  const holdings: StatementHolding[] = [];
  let current: { isin: string; parts: string[] } | null = null;
  let inTable = false;
  for (const line of lines) {
    if (holdingHeading.test(line)) {
      inTable = true;
      current = null;
      continue;
    }
    if (!inTable) continue;
    if (dematEnd.test(line)) {
      inTable = false;
      current = null;
      continue;
    }
    const isin = isinPattern.exec(line);
    const startsHolding = isin && line.startsWith(isin[1]);
    let rest = line;
    if (startsHolding) {
      current = { isin: isin[1], parts: [] };
      rest = line.slice(isin[1].length).trim();
    }
    if (!current) continue;
    const numbers = dematNumbers.exec(rest);
    if (numbers) {
      const before = rest.slice(0, numbers.index).trim();
      if (before) current.parts.push(before);
      holdings.push({
        isin: current.isin,
        name: securityName(current.parts),
        price: number(numbers[6]),
        quantity: number(numbers[1]),
        value: number(numbers[7]),
      });
      current = null;
    } else if (rest && !/^ISIN Security\b/u.test(rest)) {
      current.parts.push(rest);
    }
  }
  return holdings;
}

function readFunds(lines: readonly string[]) {
  const holdings: StatementHolding[] = [];
  let inTable = false;
  let nameParts: string[] = [];
  for (const line of lines) {
    if (fundHeading.test(line)) {
      inTable = true;
      nameParts = [];
      continue;
    }
    if (!inTable) continue;
    const row = fundRow.exec(line);
    if (!row) {
      if (schemeStart.test(line)) nameParts = [line];
      else if (nameParts.length > 0) nameParts.push(line);
      continue;
    }
    const before = line.slice(0, row.index).trim();
    const parts = schemeStart.test(before) ? [before] : [...nameParts, before];
    holdings.push({
      isin: row[1],
      name: parts.join(" ").replace(schemeStart, "").replace(/\s+/gu, " ").trim(),
      price: number(row[5]),
      quantity: number(row[4]),
      value: number(row[7]),
    });
    nameParts = [];
  }
  return holdings;
}

export function parseCdslStatement(text: string): CdslParseResult {
  if (!/Central Depository Services \(India\) Limited/u.test(text) || !/CONSOLIDATED ACCOUNT STATEMENT/u.test(text)) {
    return { reason: "notCdsl", status: "unsupported" };
  }
  const lines = englishLines(text);
  const dates = new Set(
    lines.flatMap((line) => {
      const match = holdingHeading.exec(line) ?? fundHeading.exec(line);
      return match ? [isoDate(match)] : [];
    }),
  );
  if (dates.size > 1) return { reason: "datesDisagree", status: "unsupported" };
  const demat = readDemat(lines);
  const funds = readFunds(lines);
  const [asOf] = [...dates];
  if (!asOf || (demat.length === 0 && funds.length === 0)) return { reason: "noHoldings", status: "unsupported" };
  return { statement: { asOf, demat, funds }, status: "ok" };
}
