import { useState } from "react";

import {
  filterHoldingReviewItems,
  sortHoldingReviewItems,
  type HoldingFilter,
  type HoldingReviewItem,
  type HoldingSort,
  type HoldingTypeFilter,
} from "./holdingsReview";
import { getAvailableTypes, getFilterCounts, hasFilterChanges } from "./holdingsViewModel";

/**
 * The market list's type, result filter and order (#860). Kept for the session
 * only: a new launch starts at every type, every result, in value order. High
 * allocation and weight order fall back while allocation is unavailable.
 */
export function useHoldingsListFilters({ allocationAvailable, items, searchQuery }: {
  allocationAvailable: boolean;
  items: HoldingReviewItem[];
  searchQuery: string;
}) {
  const [selectedFilter, setFilter] = useState<HoldingFilter>("all");
  const [selectedSort, setSort] = useState<HoldingSort>("value");
  const [type, setType] = useState<HoldingTypeFilter>("all");
  const filter = !allocationAvailable && selectedFilter === "high-allocation" ? "all" : selectedFilter;
  const sort = !allocationAvailable && selectedSort === "weight" ? "value" : selectedSort;

  return {
    clear: hasFilterChanges(selectedFilter, selectedSort)
      ? () => {
        setFilter("all");
        setSort("value");
      }
      : undefined,
    // Result counts within the chosen type, so they match the list they filter.
    counts: getFilterCounts(filterHoldingReviewItems(items, "all", "", type), allocationAvailable),
    filter,
    setFilter,
    setSort,
    setType,
    sort,
    type,
    types: getAvailableTypes(items, type),
    visibleItems: sortHoldingReviewItems(filterHoldingReviewItems(items, filter, searchQuery, type), sort),
  };
}
