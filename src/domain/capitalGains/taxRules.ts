import { suggestsInternational } from "@/src/domain/assets/fundClassification";
import type { Asset, TaxCategory } from "@/src/types";

export type { TaxCategory };

/**
 * Capital-gains tax rules (#900), as dated in
 * docs/design/capital-gains-contract.md. Each rule names the sale or purchase
 * dates it applies to; nothing here computes tax payable.
 */

export const taxCategoryLabels: Record<TaxCategory, string> = {
  listedEquity: "Listed equity",
  equityFund: "Equity-oriented fund",
  debtFund: "Debt fund",
  otherFund: "Gold and other non-equity fund",
  crypto: "Crypto (VDA)",
};

/** The first sale date the report supports: financial year 2024-25. */
export const firstSupportedSaleDate = "2024-04-01";
/** Finance (No. 2) Act, 2024: new rates, holding periods and exemption. */
export const july2024ChangeDate = "2024-07-23";
/** Debt-fund units bought from this date are short-term however long they are held (section 50AA). */
export const specifiedFundStartDate = "2023-04-01";
/**
 * From this sale date a specified fund is only one with more than 65% in debt
 * (Finance (No. 2) Act, 2024; section 76(5)(b) of the Income-tax Act, 2025).
 * Before it, funds with at most 35% in Indian equity, such as gold and
 * international funds, were also specified.
 */
export const narrowedSpecifiedFundDate = "2025-04-01";
/** Shares and equity fund units bought before this date use the 31 January 2018 value rule. */
export const grandfatheringCutoff = "2018-02-01";

export type Term = "short" | "long";

/**
 * The category CogVest suggests for an asset, or null when its gains are not
 * capital gains in this report (Cash, PPF, fixed deposits, bonds, other).
 */
export function suggestTaxCategory(asset: Asset): TaxCategory | null {
  if (asset.currency !== "INR") return null;
  if (asset.assetClass === "crypto") return "crypto";
  if (asset.assetClass === "cash") return null;
  const type = asset.instrumentType;
  if (type === "ppf" || type === "fixedDeposit" || type === "cash" || type === "bond" || type === "other") return null;
  if (asset.assetClass === "stock" && (type === undefined || type === "stock")) return "listedEquity";
  if (type === "arbitrageFund") return "equityFund";
  if (type === "liquidFund" || type === "debt" || asset.assetClass === "debt") return "debtFund";
  // Mostly overseas shares: not equity-oriented for tax. A saved flag wins; an
  // unset one falls back to the name and ticker rule (#929).
  if (asset.sectorType === "commodities" || (asset.international ?? suggestsInternational(asset))) return "otherFund";
  if (type === "etf" || type === "mutualFund" || asset.assetClass === "etf") return "equityFund";
  return null;
}

/** Listed on an Indian exchange: an ETF or share, not a mutual fund unit. */
export function isListedUnit(asset: Asset) {
  if (asset.instrumentType === "mutualFund" || asset.instrumentType === "liquidFund" || asset.instrumentType === "arbitrageFund") {
    return false;
  }
  return asset.exchange === "NSE" || asset.exchange === "BSE";
}

export type HoldingRule =
  | { kind: "term"; months: number }
  | { kind: "alwaysShort"; reason: "specifiedFund" }
  | { kind: "noTerm" };

/** How long a lot must be held to be long-term, given what it is and when it was bought and sold. */
export function holdingRule(category: TaxCategory, listed: boolean, acquiredOn: string, soldOn: string): HoldingRule {
  const afterChange = soldOn >= july2024ChangeDate;
  switch (category) {
    case "listedEquity":
    case "equityFund":
      return { kind: "term", months: 12 };
    case "crypto":
      return { kind: "noTerm" };
    case "debtFund":
      if (acquiredOn >= specifiedFundStartDate) return { kind: "alwaysShort", reason: "specifiedFund" };
      return { kind: "term", months: afterChange ? (listed ? 12 : 24) : 36 };
    case "otherFund":
      // Gold and international units bought from 1 April 2023 were specified
      // funds only for sales before the definition narrowed on 1 April 2025.
      if (acquiredOn >= specifiedFundStartDate && soldOn < narrowedSpecifiedFundDate) {
        return { kind: "alwaysShort", reason: "specifiedFund" };
      }
      return { kind: "term", months: afterChange ? (listed ? 12 : 24) : 36 };
  }
}

/** The rate a gain is taxed at, as a label for the user to check. Never applied. */
export function rateLabel(category: TaxCategory, term: Term | null, soldOn: string) {
  const afterChange = soldOn >= july2024ChangeDate;
  if (category === "crypto") return "30% flat";
  if (category === "listedEquity" || category === "equityFund") {
    if (term === "short") return afterChange ? "20%" : "15%";
    return afterChange ? "12.5% above the yearly exemption" : "10% above the yearly exemption";
  }
  if (term === "short") return "Slab rate";
  return afterChange ? "12.5%" : "20% with indexation";
}

/** The yearly long-term exemption shared by listed equity and equity-oriented funds. */
export function equityLongTermExemption(financialYearStart: number) {
  return financialYearStart >= 2024 ? 125_000 : 100_000;
}

function parts(date: string) {
  const [year, month, day] = date.split("-").map(Number);
  return { year, month, day };
}

/** The same calendar day `months` later, clamped to the month's last day (29 Feb + 12 months = 28 Feb). */
export function addMonths(date: string, months: number) {
  const { year, month, day } = parts(date);
  const index = year * 12 + (month - 1) + months;
  const nextYear = Math.floor(index / 12);
  const nextMonth = (index % 12) + 1;
  const lastDay = new Date(Date.UTC(nextYear, nextMonth, 0)).getUTCDate();
  return `${nextYear}-${String(nextMonth).padStart(2, "0")}-${String(Math.min(day, lastDay)).padStart(2, "0")}`;
}

/** Held for more than `months`: sold after the anniversary, not on it. */
export function isLongTerm(acquiredOn: string, soldOn: string, months: number) {
  return soldOn > addMonths(acquiredOn, months);
}

export function daysBetween(from: string, to: string) {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/** The financial year a date falls in, by its starting calendar year (April to March). */
export function financialYearOf(date: string) {
  const { year, month } = parts(date);
  return month >= 4 ? year : year - 1;
}

export function financialYearRange(startYear: number) {
  const label = startYear >= 2026
    ? `Tax year ${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`
    : `FY ${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
  return { startYear, from: `${startYear}-04-01`, to: `${startYear + 1}-03-31`, label };
}
