import type { CdslStatement } from "@/src/domain/depositoryStatement/cdslCas";
import { checkStatement } from "@/src/domain/depositoryStatement/compare";
import type { Asset, OpeningPosition, StockSplitEvent, Trade } from "@/src/types";

// Synthetic holdings only.
const stock = (id: string, isin?: string, extra: Partial<Asset> = {}): Asset => ({
  id, name: `Synthetic ${id}`, symbol: id.toUpperCase(), ticker: `${id.toUpperCase()}.NS`, currency: "INR",
  assetClass: "stock", exchange: "NSE", ...(isin ? { isin } : {}), ...extra,
});
const fund = (id: string, isin: string): Asset => ({
  id, name: `Synthetic ${id} fund`, symbol: id.toUpperCase(), ticker: id.toUpperCase(), currency: "INR",
  assetClass: "etf", instrumentType: "mutualFund", isin,
});
let next = 0;
const trade = (assetId: string, type: "buy" | "sell", date: string, quantity: number): Trade =>
  ({ id: `t${next += 1}`, assetId, type, date, quantity, pricePerUnit: 100, totalValue: quantity * 100 } as Trade);
const opening = (assetId: string, quantity: number, date = "2024-01-10"): OpeningPosition =>
  ({ id: `o${next += 1}`, assetId, averageCostPrice: 100, date, quantity });

const statement: CdslStatement = {
  asOf: "2026-09-30",
  demat: [
    { isin: "INE000A01011", name: "MATCHED LTD", price: 10, quantity: 50, value: 500 },
    { isin: "INE000B01012", name: "DIFFERENT LTD", price: 10, quantity: 120, value: 1200 },
    { isin: "INE000C01013", name: "MISSING LTD", price: 10, quantity: 20, value: 200 },
  ],
  funds: [
    { isin: "INF000D01014", name: "Two Folio Fund", price: 10, quantity: 200, value: 2000 },
    { isin: "INF000D01014", name: "Two Folio Fund", price: 10, quantity: 100.5, value: 1005 },
  ],
};

function check(assets: Asset[], trades: Trade[], openingPositions: OpeningPosition[] = []) {
  return checkStatement({ assets, openingPositions, statement, trades });
}

describe("depository statement check (#952)", () => {
  it("sorts each ISIN into matches, different, only in the statement and only in CogVest", () => {
    const result = check(
      [stock("a", "INE000A01011"), stock("b", "ine000b01012"), fund("d", "INF000D01014"), stock("e")],
      [
        trade("a", "buy", "2025-01-10", 50),
        trade("b", "buy", "2025-01-10", 100),
        trade("d", "buy", "2025-02-10", 300.5),
        trade("e", "buy", "2025-03-10", 5),
      ],
    );

    expect(result.counts).toEqual({ different: 1, likelySame: 0, matches: 2, onlyCogVest: 1, onlyStatement: 1 });
    expect(result.rows).toEqual([
      { assetIds: ["b"], cogvestQuantity: 100, isin: "INE000B01012", kind: "different", name: "DIFFERENT LTD", section: "demat", statementQuantity: 120 },
      { isin: "INE000C01013", kind: "onlyStatement", name: "MISSING LTD", section: "demat", statementQuantity: 20 },
      { assetId: "e", cogvestQuantity: 5, isin: null, kind: "onlyCogVest", name: "Synthetic e" },
      { assetIds: ["a"], isin: "INE000A01011", kind: "matches", name: "MATCHED LTD", quantity: 50, section: "demat" },
      // Two folios of one fund add up.
      { assetIds: ["d"], isin: "INF000D01014", kind: "matches", name: "Two Folio Fund", quantity: 300.5, section: "fund" },
    ]);
  });

  it("pairs a statement line with a holding that has no ISIN and the same units (#970)", () => {
    const result = check([stock("e"), stock("f", undefined, { name: "Synthetic Missing" })], [
      trade("e", "buy", "2025-03-10", 5),
      trade("f", "buy", "2025-03-10", 20),
    ]);

    expect(result.counts).toMatchObject({ likelySame: 1, onlyCogVest: 1 });
    expect(result.rows.find((row) => row.kind === "likelySame")).toEqual({
      assetId: "f", cogvestName: "Synthetic Missing", isin: "INE000C01013", kind: "likelySame", name: "MISSING LTD",
      quantity: 20, section: "demat",
    });
    // Nothing is saved by the check itself.
    expect(result.rows.some((row) => row.kind === "onlyStatement" && row.isin === "INE000C01013")).toBe(false);
  });

  it("never pairs when it's ambiguous or the holding already has an ISIN", () => {
    // Two holdings with the statement line's units.
    const two = check([stock("f"), stock("g")], [trade("f", "buy", "2025-03-10", 20), trade("g", "buy", "2025-03-10", 20)]);
    expect(two.counts).toMatchObject({ likelySame: 0, onlyCogVest: 2 });
    // Units that differ.
    const differ = check([stock("f")], [trade("f", "buy", "2025-03-10", 19)]);
    expect(differ.counts).toMatchObject({ likelySame: 0, onlyCogVest: 1 });
    // A holding with another ISIN saved is a different security.
    const saved = check([stock("f", "INE000Z09999")], [trade("f", "buy", "2025-03-10", 20)]);
    expect(saved.counts).toMatchObject({ likelySame: 0, onlyCogVest: 1 });
    // Two statement lines with the same units as the one holding.
    const twoLines = checkStatement({
      assets: [stock("f")], openingPositions: [], trades: [trade("f", "buy", "2025-03-10", 20)],
      statement: { ...statement, demat: [...statement.demat, { isin: "INE000Y01019", name: "OTHER LTD", price: 10, quantity: 20, value: 200 }] },
    });
    expect(twoLines.counts).toMatchObject({ likelySame: 0 });
  });

  it("counts records up to the statement date only, with splits applied", () => {
    const split: StockSplitEvent = {
      effectiveDate: "2025-06-01", evidence: { publishedDate: "2025-05-01", url: "https://example.com/split", verifiedDate: "2025-05-02" },
      id: "sp", kind: "split", newIsin: "INE000A01011", newShares: 2, oldIsin: "INE000A01010", oldShares: 1,
    };
    const result = check(
      [stock("a", "INE000A01011", { stockSplits: [split] }), stock("b", "INE000B01012")],
      [
        trade("a", "buy", "2025-01-10", 25),
        // After the statement date: not counted.
        trade("b", "buy", "2025-01-10", 120),
        trade("b", "sell", "2026-10-02", 20),
      ],
    );

    expect(result.rows.find((row) => row.isin === "INE000A01011")?.kind).toBe("matches");
    expect(result.rows.find((row) => row.isin === "INE000B01012")?.kind).toBe("matches");
  });

  it("calls a saved ISIN with nothing held a difference, and ignores what a statement can't hold", () => {
    const result = check(
      [
        stock("b", "INE000B01012"),
        stock("coin", undefined, { assetClass: "crypto", exchange: "CRYPTO" }),
        stock("usd", "INE000A01011", { currency: "USD" }),
      ],
      [trade("b", "buy", "2025-01-10", 10), trade("b", "sell", "2025-02-10", 10), trade("coin", "buy", "2025-01-10", 1)],
      [opening("usd", 50)],
    );

    expect(result.rows.find((row) => row.isin === "INE000B01012")).toMatchObject({ cogvestQuantity: 0, kind: "different" });
    expect(result.rows.some((row) => row.kind === "onlyCogVest")).toBe(false);
    // The USD holding can't match, so the statement's line stands alone.
    expect(result.rows.find((row) => row.isin === "INE000A01011")?.kind).toBe("onlyStatement");
  });

  it("treats quantities within rounding as a match", () => {
    const result = check([stock("a", "INE000A01011")], [trade("a", "buy", "2025-01-10", 50.000000001)]);
    expect(result.rows.find((row) => row.isin === "INE000A01011")?.kind).toBe("matches");
  });
});
