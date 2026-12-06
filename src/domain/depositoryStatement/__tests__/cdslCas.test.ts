import { parseCdslStatement } from "@/src/domain/depositoryStatement/cdslCas";
import { cdslStatementFixtureText } from "@/src/testing/cdslStatementFixture";

describe("CDSL statement parser (#952, #968)", () => {
  it("reads the demat and fund holdings as on the statement date", () => {
    const result = parseCdslStatement(cdslStatementFixtureText);
    if (result.status !== "ok") throw new Error(result.reason);

    expect(result.statement.asOf).toBe("2026-09-30");
    expect(result.statement.demat).toEqual([
      { isin: "INE000S01010", name: "SYNTHETIC INDUSTRIES LTD", price: 1200.5, quantity: 50, value: 60025 },
      // The current balance counts, pledged units included.
      { isin: "INE000P02020", name: "SAMPLE POWER COMPANY LIMITED", price: 40, quantity: 1250, value: 50000 },
      { isin: "INE000M03030", name: "SAMPLE MOTORS LIMITED", price: 700, quantity: 10, value: 7000 },
      { isin: "INF000N01AB1", name: "SAMPLE NIFTY INDEX ETF", price: 325, quantity: 300, value: 97500 },
    ]);
    expect(result.statement.funds).toEqual([
      { isin: "INF000F01CD2", name: "Sample Flexi Cap Fund - Direct Growth", price: 50.1234, quantity: 1000.5, value: 50148.46 },
      { isin: "INF000L01EF3", name: "Sample Liquid Fund - Direct Plan - Growth", price: 3000, quantity: 10.25, value: 30750 },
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

  it("joins a wrapped number when the cut falls before the decimal point", () => {
    const text = cdslStatementFixtureText
      .replace("Fund - INF000L01EF3 76543210/12 ARN- 50.00 0 .20 0 750.00 2.50", "Fund - INF000L01EF3 76543210/12 ARN- 0.0000 30,000.00 30,750.00 0 .20 0 750.00 2.50")
      .replace("Direct Plan - Growth DIRECT 10.250 3000.0000 30,000.00 30,7", "Direct Plan - Growth DIRECT 10.250 300");
    const result = parseCdslStatement(text);
    if (result.status !== "ok") throw new Error(result.reason);
    expect(result.statement.funds[1]).toMatchObject({ isin: "INF000L01EF3", price: 3000, quantity: 10.25, value: 30750 });
  });

  it("still reads a fund row printed on one line", () => {
    const text = cdslStatementFixtureText
      .replace("Fund - INF000L01EF3 76543210/12 ARN- 50.00 0 .20 0 750.00 2.50\n", "")
      .replace(
        "Direct Plan - Growth DIRECT 10.250 3000.0000 30,000.00 30,7",
        "Fund - Direct Plan - Growth INF000L01EF3 76543210/12 DIRECT 10.250 3000.0000 30,000.00 30,750.00 0 .20 0 750.00 2.50",
      );
    const result = parseCdslStatement(text);
    if (result.status !== "ok") throw new Error(result.reason);
    expect(result.statement.funds[1]).toEqual({
      isin: "INF000L01EF3", name: "Sample Liquid Fund - Direct Plan - Growth", price: 3000, quantity: 10.25, value: 30750,
    });
  });

  it("refuses statements it can't read, never guessing", () => {
    expect(parseCdslStatement("CAMS Consolidated Account Statement")).toEqual({ reason: "notCdsl", status: "unsupported" });
    const noHoldings = cdslStatementFixtureText.split("Summary of Holdings")[0];
    expect(parseCdslStatement(noHoldings)).toEqual({ reason: "noHoldings", status: "unsupported" });
    const twoDates = cdslStatementFixtureText.replace("MUTUAL FUND UNITS HELD AS ON 30-09-2026", "MUTUAL FUND UNITS HELD AS ON 31-08-2026");
    expect(parseCdslStatement(twoDates)).toEqual({ reason: "datesDisagree", status: "unsupported" });
  });

  it("refuses a statement whose rows don't add up to its totals", () => {
    const misreadDemat = cdslStatementFixtureText.replace("10.000 700.0000 7,000.00", "10.000 700.0000 70,000.00");
    expect(parseCdslStatement(misreadDemat)).toEqual({ reason: "unreadable", status: "unsupported" });
    const droppedRow = cdslStatementFixtureText.replace(
      "INE000M03030 SAMPLE MOTORS LIMITED-\nEQUITY SHARES OF RS.2/- 10.000 -- -- -- 10.000 700.0000 7,000.00\n",
      "",
    );
    expect(parseCdslStatement(droppedRow)).toEqual({ reason: "unreadable", status: "unsupported" });
    const misreadFund = cdslStatementFixtureText.replace("Grand Total 78,750.00 85,398.46", "Grand Total 78,750.00 95,398.46");
    expect(parseCdslStatement(misreadFund)).toEqual({ reason: "unreadable", status: "unsupported" });
    // Units times NAV must give the value.
    const brokenFund = cdslStatementFixtureText.replace("DIRECT 1000.500 50.1234", "DIRECT 100.500 50.1234");
    expect(parseCdslStatement(brokenFund)).toEqual({ reason: "unreadable", status: "unsupported" });
    const noTotal = cdslStatementFixtureText.replace(/\nPortfolio Value .*\n/u, "\n");
    expect(parseCdslStatement(noTotal)).toEqual({ reason: "unreadable", status: "unsupported" });
  });

  it("reads Windows line endings", () => {
    const result = parseCdslStatement(cdslStatementFixtureText.replace(/\n/gu, "\r\n"));
    expect(result.status === "ok" && result.statement.demat).toHaveLength(4);
  });

  it("reads a second demat account's holdings table", () => {
    const second = [
      "ISIN Security Current Frozen Pledge Pledge Free Market Value",
      "INE000S01010 SYNTHETIC INDUSTRIES LTD #EQUITY 5.000 -- -- -- 5.000 1200.5000 6,002.50",
      "Portfolio Value ` 6,002.50 as on 30-09-2026",
    ].join("\n");
    const result = parseCdslStatement(cdslStatementFixtureText.replace("Page 5 of 6", `${second}\nPage 5 of 6`));
    if (result.status !== "ok") throw new Error(result.reason);
    expect(result.statement.demat.filter((holding) => holding.isin === "INE000S01010").map((holding) => holding.quantity)).toEqual([50, 5]);
  });
});
