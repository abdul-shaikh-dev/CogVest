import { parseCdslStatement } from "@/src/domain/depositoryStatement/cdslCas";
import { cdslStatementFixtureText } from "@/src/testing/cdslStatementFixture";

describe("CDSL statement parser (#952)", () => {
  it("reads the demat and fund holdings as on the statement date", () => {
    const result = parseCdslStatement(cdslStatementFixtureText);
    if (result.status !== "ok") throw new Error(result.reason);

    expect(result.statement.asOf).toBe("2026-09-30");
    expect(result.statement.demat).toEqual([
      { isin: "INE000S01010", name: "SYNTHETIC INDUSTRIES LTD", price: 1200.5, quantity: 50, value: 60025 },
      // The current balance counts, pledged units included.
      { isin: "INE000P02020", name: "SAMPLE POWER COMPANY LIMITED", price: 40, quantity: 1250, value: 50000 },
      { isin: "INE000M03030", name: "SAMPLE MOTORS LIMITED", price: 700, quantity: 10, value: 7000 },
      { isin: "INF000N01AB1", name: "SAMPLE AMC LTD", price: 325, quantity: 300, value: 97500 },
    ]);
    expect(result.statement.funds).toEqual([
      { isin: "INF000F01CD2", name: "Sample Flexi Cap Fund - Direct Growth", price: 50.1234, quantity: 1000.5, value: 50148.42 },
      { isin: "INF000L01EF3", name: "Sample Liquid Fund - Direct Growth", price: 3000, quantity: 10.25, value: 30750 },
      { isin: "INF000U01GH4", name: "Sample US Specific Equity Fund of Fund - Direct Plan- Growth", price: 15, quantity: 200, value: 3000 },
      { isin: "INF000U01GH4", name: "Sample US Specific Equity Fund of Fund - Direct Plan- Growth", price: 15, quantity: 100, value: 1500 },
    ]);
  });

  it("skips the transaction history and account details", () => {
    const result = parseCdslStatement(cdslStatementFixtureText);
    if (result.status !== "ok") throw new Error(result.reason);
    const text = JSON.stringify(result.statement);

    expect(text).not.toContain("PAYOUT");
    expect(text).not.toContain("SAMPLE INVESTOR NAME");
    expect(text).not.toContain("BROKING");
  });

  it("refuses statements it can't read, never guessing", () => {
    expect(parseCdslStatement("CAMS Consolidated Account Statement")).toEqual({ reason: "notCdsl", status: "unsupported" });
    const noHoldings = cdslStatementFixtureText.split("HOLDING STATEMENT")[0];
    expect(parseCdslStatement(noHoldings)).toEqual({ reason: "noHoldings", status: "unsupported" });
    const twoDates = cdslStatementFixtureText.replace("MUTUAL FUND UNITS HELD AS ON 30-09-2026", "MUTUAL FUND UNITS HELD AS ON 31-08-2026");
    expect(parseCdslStatement(twoDates)).toEqual({ reason: "datesDisagree", status: "unsupported" });
  });

  it("reads Windows line endings and a page break between holdings", () => {
    const result = parseCdslStatement(cdslStatementFixtureText.replace(/\n/gu, "\r\n"));
    expect(result.status === "ok" && result.statement.demat).toHaveLength(4);
  });

  it("reads a second demat account's holdings table", () => {
    const second = [
      "HOLDING STATEMENT AS ON 30-09-2026",
      "ISIN Security CurrentBal FrozenBal PledgeBal PledgeSetupBal Free Bal MarketPrice /FaceValue Value (`)",
      "INE000S01010 SYNTHETIC INDUSTRIES LTD #EQUITY 5.000 -- -- -- 5.000 1200.5000 6,002.50",
      "Portfolio Value ` 6,002.50 as on 30-09-2026",
    ].join("\n");
    const result = parseCdslStatement(cdslStatementFixtureText.replace("MUTUAL FUND UNITS HELD WITH", `${second}\nMUTUAL FUND UNITS HELD WITH`));
    if (result.status !== "ok") throw new Error(result.reason);
    expect(result.statement.demat.filter((holding) => holding.isin === "INE000S01010").map((holding) => holding.quantity)).toEqual([50, 5]);
  });
});
