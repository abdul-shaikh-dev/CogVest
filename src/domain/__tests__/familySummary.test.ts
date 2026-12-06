import fs from "node:fs";
import path from "node:path";

import {
  createFamilySummary, familySummaryAssetGroup, familySummaryFileName, familySummaryGroups, familySummaryJson,
  familySummaryPreview, localTimestamp, type FamilySummaryRow,
} from "@/src/domain/familySummary";
import { calculateHoldings } from "@/src/domain/calculations/holdings";
import type { InstrumentType } from "@/src/types";
import { familySummarySeed } from "@/src/testing/familySummaryFixture";

// Synthetic data only (#966). The committed v1 fixture is regenerated from the seed.
const fixturePath = path.join(__dirname, "../../testing/familySummaryFixture.v1.json");

// createdAt is local time with its offset, so it alone depends on the time zone (CI also runs in UTC).
const fixtureCreatedAt = "2026-12-06T10:00:00.000+05:30";
const summary = () => ({ ...createFamilySummary(familySummarySeed()), createdAt: fixtureCreatedAt });
const byKey = (key: string) => {
  const found = summary().rows.find((row) => row.key === key);
  if (!found) throw new Error(`no row ${key}`);
  return found;
};

describe("family summary (#966)", () => {
  it("matches the committed v1 fixture", () => {
    const json = familySummaryJson(summary());
    if (process.env.UPDATE_FAMILY_SUMMARY_FIXTURE === "1") fs.writeFileSync(fixturePath, json);
    // Git may check the file out with CRLF on Windows.
    expect(json).toBe(fs.readFileSync(fixturePath, "utf8").replaceAll("\r\n", "\n"));
  });

  it("writes the v1 header and only the INR rows into the total", () => {
    const result = summary();
    expect(result).toMatchObject({
      appVersion: "1.0.48", asOf: "2026-12-06", baseCurrency: "INR",
      format: "cogvest-family-summary", formatVersion: 1,
    });
    expect(result.totals.excludedGroups).toEqual(["crypto", "futuresAccounts"]);
    const inr = result.rows.filter((row) => row.inrValue !== null).reduce((sum, row) => sum + (row.inrValue ?? 0), 0);
    expect(result.totals.inrValue).toBeCloseTo(inr, 2);
    expect(result.totals.rowsWithoutInrValue).toBe(result.rows.filter((row) => row.inrValue === null).length);
  });

  it("writes createdAt as local time with its offset, for the same instant", () => {
    const now = familySummarySeed().now;
    const createdAt = createFamilySummary(familySummarySeed()).createdAt;
    expect(createdAt).toBe(localTimestamp(now));
    expect(createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}[+-]\d{2}:\d{2}$/u);
    expect(new Date(createdAt).getTime()).toBe(now.getTime());
  });

  it("covers every group, and every row has every field", () => {
    const result = summary();
    expect(new Set(result.rows.map((row) => row.group))).toEqual(new Set(familySummaryGroups));
    const fields = ["fx", "group", "identifiers", "inrValue", "institution", "key", "name", "nativeCurrency",
      "nativeValue", "notes", "units", "valueAsOf", "valueSource"];
    for (const row of result.rows) {
      expect(Object.keys(row).sort()).toEqual(fields);
      expect(row.fx).toBeNull();
    }
  });

  it("keeps keys unique and orders rows by group, then name, then key", () => {
    const rows = summary().rows;
    expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
    const order = rows.map((row) => familySummaryGroups.indexOf(row.group));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // Two holdings share a name; the key settles their order.
    const shared = rows.filter((row) => row.name === "Sample Bank Ltd").map((row) => row.key);
    expect(shared).toEqual(["cogvest:asset:a-bank", "cogvest:asset:a-bank-bse"]);
  });

  it("values holdings with the same function as Holdings, with the price's own date and source", () => {
    const seed = familySummarySeed();
    const holdings = calculateHoldings({ ...seed, assets: [...seed.assets], openingPositions: [], quoteCache: { ...seed.quoteCache },
      trades: [...seed.trades] });
    const bank = holdings.find((holding) => holding.asset.id === "a-bank");
    expect(byKey("cogvest:asset:a-bank")).toMatchObject({
      group: "listedSharesAndEtfs", identifiers: { exchange: "NSE", isin: "INE000A01011", symbol: "SMPLBANK" },
      inrValue: bank?.currentValue, units: 40, valueAsOf: "2026-12-05", valueSource: "NSE close",
    });
    expect(byKey("cogvest:asset:a-fund")).toMatchObject({ group: "mutualFunds", valueSource: "AMFI NAV" });
    expect(byKey("cogvest:asset:a-liquid")).toMatchObject({ group: "mutualFunds" });
    expect(byKey("cogvest:asset:a-etf")).toMatchObject({ group: "listedSharesAndEtfs", valueSource: "Yahoo Finance" });
  });

  it("keeps a stale manual price's own date and a holding with no price as nulls", () => {
    expect(byKey("cogvest:asset:a-bond")).toMatchObject({
      group: "otherHoldings", nativeValue: 3036.75, valueAsOf: "2026-06-30", valueSource: "Price you entered",
    });
    expect(byKey("cogvest:asset:a-new")).toMatchObject({
      inrValue: null, nativeValue: null, notes: "No price yet.", units: 10, valueAsOf: null, valueSource: null,
    });
  });

  it("never gives a USD value in INR without a rate", () => {
    // V1 can't value USD holdings, so the row keeps its units and nothing else.
    expect(byKey("cogvest:asset:a-usd")).toMatchObject({
      fx: null, group: "usdHoldings", identifiers: { exchange: null, isin: null, symbol: "SUSX" }, inrValue: null,
      nativeCurrency: "USD", nativeValue: null, notes: "No USD to INR rate in CogVest yet.", units: 2.5, valueAsOf: null,
    });
  });

  it("keeps a holding CogVest can't value, with its units", () => {
    expect(byKey("cogvest:asset:a-unlinked")).toMatchObject({
      group: "listedSharesAndEtfs", nativeValue: null, notes: "CogVest can't price this holding yet.", units: 7,
    });
  });

  it("groups cash by institution, with one row for entries without one, and drops zero balances", () => {
    const cash = summary().rows.filter((row) => row.group === "cash");
    expect(cash.map((row) => [row.key, row.institution, row.nativeValue])).toEqual([
      ["cogvest:cash:label:sample bank", "Sample Bank", 70000],
      ["cogvest:cash:none", null, 12345.67],
    ]);
  });

  it("never gives a cash label the no-institution key, even a label of \"none\"", () => {
    const seed = familySummarySeed();
    const rows = createFamilySummary({ ...seed, cashEntries: [
      { amount: 10, date: "2026-11-01", id: "x1", institution: "None", label: "Synthetic", purpose: "capitalContribution", type: "addition" },
      { amount: 20, date: "2026-11-01", id: "x2", label: "Synthetic", purpose: "capitalContribution", type: "addition" },
    ] }).rows.filter((row) => row.group === "cash");
    expect(rows.map((row) => row.key)).toEqual(["cogvest:cash:label:none", "cogvest:cash:none"]);
  });

  it("keeps open, matured and not-yet-started deposits, and drops closed ones", () => {
    expect(byKey("cogvest:fixedDeposit:fd-matured")).toMatchObject({ nativeValue: 107500, valueSource: "Maturity amount" });
    expect(byKey("cogvest:fixedDeposit:fd-accruing")).toMatchObject({ valueAsOf: "2026-12-06", valueSource: "Accrued value" });
    expect(byKey("cogvest:fixedDeposit:fd-later")).toMatchObject({ nativeValue: null, notes: "Starts on 2026-12-20." });
    expect(summary().rows.some((row) => row.key === "cogvest:fixedDeposit:fd-closed")).toBe(false);
  });

  it("gives PPF and EPF accounts, with a 4-digit suffix only, and drops closed EPF and linked legacy assets", () => {
    expect(byKey("cogvest:ppf:ppf-main")).toMatchObject({
      identifiers: { accountNumberSuffix: "4321" }, institution: "Sample Post Office", nativeValue: 250000,
      valueAsOf: "2026-04-01", valueSource: "Confirmed balance",
    });
    expect(byKey("cogvest:ppf:ppf-short").identifiers).toEqual({ accountNumberSuffix: null });
    expect(byKey("cogvest:epf:epf-now")).toMatchObject({
      identifiers: { employerLabel: "Sample Employer Pvt Ltd" }, institution: "EPFO", nativeValue: 345678.9,
      valueAsOf: "2026-09-30", valueSource: "Recorded balance",
    });
    expect(byKey("cogvest:epf:epf-trust")).toMatchObject({ identifiers: { employerLabel: null }, institution: "Employer trust" });
    const keys = summary().rows.map((row) => row.key);
    expect(keys).not.toContain("cogvest:epf:epf-closed");
    expect(keys).not.toContain("cogvest:asset:a-ppf-legacy");
  });

  it("leaves out crypto and sold holdings, and nothing from the excluded collections", () => {
    const text = familySummaryJson(summary());
    for (const absent of ["a-coin", "Sample Coin", "a-sold", "t-1", "Synthetic cash", "pricePerUnit", "totalValue", "fees"]) {
      expect(text).not.toContain(absent);
    }
  });

  it("maps every instrument type to exactly one group or the exclusions", () => {
    const types: Record<InstrumentType, true> = {
      arbitrageFund: true, bond: true, cash: true, crypto: true, debt: true, etf: true, fixedDeposit: true,
      liquidFund: true, mutualFund: true, other: true, ppf: true, stock: true,
    };
    for (const instrumentType of Object.keys(types) as InstrumentType[]) {
      const group = familySummaryAssetGroup({ assetClass: "stock", currency: "INR", instrumentType });
      expect([...familySummaryGroups, "excluded"]).toContain(group);
    }
    expect(familySummaryAssetGroup({ assetClass: "crypto", currency: "INR" })).toBe("excluded");
    expect(familySummaryAssetGroup({ assetClass: "stock", currency: "USD", instrumentType: "stock" })).toBe("usdHoldings");
  });

  it("does not change its input, and gives the preview and file name", () => {
    const seed = familySummarySeed();
    const before = JSON.stringify(seed);
    const result = createFamilySummary(seed);
    expect(JSON.stringify(seed)).toBe(before);
    const preview = familySummaryPreview(result);
    expect(preview.counts.map((item) => item.group)).toEqual(familySummaryGroups);
    expect(preview.counts.reduce((sum, item) => sum + item.count, 0)).toBe(result.rows.length);
    expect(familySummaryFileName(result.asOf)).toBe("cogvest-family-summary-2026-12-06.json.age");
  });

  it("rounds money to the paisa", () => {
    for (const row of summary().rows as FamilySummaryRow[]) {
      if (row.nativeValue !== null) expect(Math.round(row.nativeValue * 100) / 100).toBe(row.nativeValue);
    }
  });
});
