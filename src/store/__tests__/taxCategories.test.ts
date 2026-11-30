import { createPortfolioStore } from "@/src/store";
import { createMemoryJsonStorage } from "@/src/services/storage";
import type { Asset, TaxCategory } from "@/src/types";

// Synthetic holdings only.
const now = () => new Date("2026-11-30T10:00:00Z");
const share: Asset = {
  assetClass: "stock", currency: "INR", exchange: "NSE", id: "syn", name: "Synthetic Industries", symbol: "SYN", ticker: "SYN.NS",
};
const fund: Asset = {
  assetClass: "etf", currency: "INR", id: "fund", instrumentType: "mutualFund", name: "Synthetic Flexi Cap Fund",
  symbol: "SYNFLEXI", ticker: "SYNFLEXI",
};
const overseas: Asset = {
  assetClass: "stock", currency: "USD", id: "us", name: "Synthetic Corp", symbol: "SYNC", ticker: "SYNC",
};

function harness() {
  const storage = createMemoryJsonStorage();
  const store = createPortfolioStore({ storage, now });
  for (const asset of [share, fund]) store.getState().addAsset(asset);
  return { storage, store };
}

const categoryOf = (store: ReturnType<typeof harness>["store"], id: string) =>
  store.getState().assets.find((asset) => asset.id === id)?.taxCategory;

describe("setTaxCategories (#932)", () => {
  it("confirms several categories in one saved update, leaving other records alone", () => {
    const { storage, store } = harness();
    const before = store.getState();
    expect(store.getState().setTaxCategories([
      { assetId: "syn", taxCategory: "listedEquity" },
      { assetId: "fund", taxCategory: "equityFund" },
    ])).toEqual({ applied: 2, status: "applied" });

    expect(categoryOf(store, "syn")).toBe("listedEquity");
    expect(categoryOf(store, "fund")).toBe("equityFund");
    expect(store.getState().quoteCache).toBe(before.quoteCache);
    expect(store.getState().monthlySnapshots).toBe(before.monthlySnapshots);
    // Survives a restart.
    const restarted = createPortfolioStore({ storage, now });
    expect(restarted.getState().assets.find((asset) => asset.id === "fund")?.taxCategory).toBe("equityFund");
  });

  it("clears a category with null, which is how Undo restores a suggestion", () => {
    const { store } = harness();
    store.getState().setTaxCategories([{ assetId: "syn", taxCategory: "listedEquity" }]);
    expect(store.getState().setTaxCategories([{ assetId: "syn", taxCategory: null }])).toEqual({ applied: 1, status: "applied" });
    expect(categoryOf(store, "syn")).toBeUndefined();
    expect(Object.hasOwn(store.getState().assets.find((asset) => asset.id === "syn")!, "taxCategory")).toBe(false);
  });

  it("rejects the whole update when one change is invalid", () => {
    const { store } = harness();
    const attempt = (changes: { assetId: string; taxCategory: TaxCategory | null }[]) => store.getState().setTaxCategories(changes);
    expect(attempt([{ assetId: "syn", taxCategory: "listedEquity" }, { assetId: "missing", taxCategory: "debtFund" }]))
      .toEqual({ assetId: "missing", reason: "notFound", status: "rejected" });
    expect(attempt([{ assetId: "fund", taxCategory: "property" as TaxCategory }]))
      .toEqual({ assetId: "fund", reason: "invalidCategory", status: "rejected" });
    // Non-INR records can only arrive from older data; seed one directly.
    store.setState({ assets: [...store.getState().assets, overseas] });
    expect(attempt([{ assetId: "us", taxCategory: "listedEquity" }]))
      .toEqual({ assetId: "us", reason: "notCovered", status: "rejected" });
    expect(categoryOf(store, "syn")).toBeUndefined();
  });
});
