import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Modal, Pressable, StyleSheet, View, type GestureResponderEvent } from "react-native";

import {
  AppText,
  androidRipple,
  getPressedStateStyle,
  minimumTouchTargetStyle,
} from "@/src/components/common";
import { interaction, useTheme } from "@/src/theme";

import type { HoldingsDestination } from "./destinationSwipe";
import type { HoldingFilter, HoldingSort, HoldingTypeFilter } from "./holdingsReview";
import { useStyles } from "./holdingsStyles";
import { filterOrder, getFilterLabel, getSortLabel, getSortMark, getTypeLabel, sortOrder } from "./holdingsViewModel";

export function DestinationTab({
  active,
  label,
  onPress,
  testID,
}: {
  active: boolean;
  label: string;
  onPress: () => void;
  testID: string;
}) {
  const styles = useStyles();
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      android_ripple={androidRipple(
        active ? interaction.primaryRippleColor : interaction.rippleColor,
      )}
      onPress={onPress}
      style={({ pressed }) => [
        styles.destinationTab,
        active && styles.destinationTabActive,
        getPressedStateStyle({ pressed }),
      ]}
      testID={testID}
    >
      <AppText color={active ? "primary" : "secondary"} weight="bold">
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * The Filter sheet (#860), kept short: one row of result chips and the sort
 * list. The type lives in its own menu on the toolbar. The list behind updates
 * at once; the sheet stays open so both can be set before closing it.
 */
export function HoldingsFilterPanel({
  allocationAvailable,
  counts,
  filter,
  onSelectFilter,
  onSelectSort,
  sort,
}: {
  allocationAvailable: boolean;
  counts: Record<HoldingFilter, number>;
  filter: HoldingFilter;
  onSelectFilter: (filter: HoldingFilter) => void;
  onSelectSort: (sort: HoldingSort) => void;
  sort: HoldingSort;
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  return (
    <>
      <View accessibilityLabel="Show holdings" accessibilityRole="radiogroup" style={styles.filterChips}>
        {filterOrder.filter((option) => option !== "all").map((option) => {
          const active = filter === option;
          const disabled = option === "high-allocation" && !allocationAvailable;
          return (
            <Pressable
              accessibilityLabel={`${getFilterLabel(option)}, ${counts[option]}`}
              accessibilityRole="radio"
              accessibilityState={{ checked: active, disabled }}
              android_ripple={androidRipple(active ? interaction.primaryRippleColor : interaction.rippleColor)}
              disabled={disabled}
              key={option}
              // A second tap clears it, back to every result.
              onPress={() => onSelectFilter(active ? "all" : option)}
              style={({ pressed }) => [
                styles.filterChip,
                minimumTouchTargetStyle,
                active && styles.filterChipActive,
                disabled && styles.filterOptionDisabled,
                getPressedStateStyle({ pressed }),
              ]}
              testID={`holdings-filter-${option}`}
            >
              <AppText color={active ? "inverse" : "secondary"} variant="caption" weight="bold">
                {`${getFilterLabel(option)} ${counts[option]}`}
              </AppText>
            </Pressable>
          );
        })}
      </View>
      <AppText accessibilityRole="header" color="secondary" variant="caption" weight="bold">Sort</AppText>
      <View accessibilityLabel="Sort holdings" accessibilityRole="radiogroup">
        {sortOrder.map((option) => {
          const checked = sort === option;
          const disabled = option === "weight" && !allocationAvailable;
          return (
            <Pressable
              accessibilityLabel={getSortLabel(option)}
              accessibilityRole="radio"
              accessibilityState={{ checked, disabled }}
              android_ripple={androidRipple(interaction.rippleColor)}
              disabled={disabled}
              key={option}
              onPress={() => onSelectSort(option)}
              style={({ pressed }) => [
                styles.sortRow,
                minimumTouchTargetStyle,
                disabled && styles.filterOptionDisabled,
                getPressedStateStyle({ pressed }),
              ]}
              testID={`holdings-sort-${option}`}
            >
              <AppText color="secondary" style={styles.sortMark} variant="caption" weight="bold">
                {getSortMark(option)}
              </AppText>
              <AppText style={[styles.flex, checked && { color: colors.primary }]} weight={checked ? "bold" : "regular"}>
                {getSortLabel(option)}
              </AppText>
              {checked ? <Ionicons accessible={false} color={colors.primary} name="checkmark" size={20} /> : null}
            </Pressable>
          );
        })}
      </View>
      {!allocationAvailable ? (
        <AppText color="secondary" variant="caption">
          High allocation and weight order need every market holding priced.
        </AppText>
      ) : null}
    </>
  );
}

/**
 * The type chip on the toolbar (#860) and the short menu it drops down: All,
 * then the types the list holds. A tap outside closes it.
 */
export function HoldingTypeMenu({ onSelect, selected, types }: {
  onSelect: (type: HoldingTypeFilter) => void;
  selected: HoldingTypeFilter;
  types: HoldingTypeFilter[];
}) {
  const styles = useStyles();
  const { colors } = useTheme();
  const [chipHeight, setChipHeight] = useState(0);
  const [menuAt, setMenuAt] = useState<{ left: number; top: number }>();
  // The chip's top-left is the touch point less its offset inside the chip;
  // the menu drops just below it.
  const open = ({ nativeEvent: touch }: GestureResponderEvent) => {
    const left = (touch?.pageX ?? 0) - (touch?.locationX ?? 0);
    const top = (touch?.pageY ?? 0) - (touch?.locationY ?? 0);
    setMenuAt({ left, top: top + chipHeight + 4 });
  };
  const close = () => setMenuAt(undefined);

  return (
    <>
      <Pressable
        accessibilityLabel={`Holding type: ${getTypeLabel(selected)}`}
        accessibilityRole="button"
        accessibilityState={{ expanded: menuAt !== undefined }}
        // The 36dp chip keeps a 48dp touch target (DESIGN.md §5).
        hitSlop={{ bottom: 6, top: 6 }}
        onLayout={({ nativeEvent }) => setChipHeight(nativeEvent.layout.height)}
        onPress={open}
        style={({ pressed }) => [styles.typeChip, selected !== "all" && styles.typeChipActive, getPressedStateStyle({ pressed })]}
        testID="holdings-type-toggle"
      >
        <AppText testID="holdings-type-label" variant="caption" weight="bold">{getTypeLabel(selected)}</AppText>
        <Ionicons accessible={false} color={colors.text.secondary} name="chevron-down" size={14} />
      </Pressable>
      {menuAt ? (
        <Modal animationType="fade" onRequestClose={close} transparent visible>
          <Pressable accessibilityLabel="Close holding type menu" onPress={close} style={StyleSheet.absoluteFill} testID="holdings-type-scrim" />
          <View accessibilityRole="menu" style={[styles.typeMenu, { left: menuAt.left, top: menuAt.top }]} testID="holdings-type-menu">
            {types.map((type) => {
              const checked = type === selected;
              return (
                <Pressable
                  accessibilityRole="menuitem"
                  accessibilityState={{ checked }}
                  key={type}
                  onPress={() => {
                    onSelect(type);
                    close();
                  }}
                  style={({ pressed }) => [styles.typeMenuItem, checked && styles.typeMenuItemActive, getPressedStateStyle({ pressed })]}
                  testID={`holdings-type-${type}`}
                >
                  <AppText color={checked ? "primary" : "secondary"} weight={checked ? "bold" : "regular"}>
                    {getTypeLabel(type)}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </Modal>
      ) : null}
    </>
  );
}

const destinationNames: Record<HoldingsDestination, string> = { market: "Market", ppf: "PPF", epf: "EPF", fd: "FD" };

/** The Market, PPF, EPF and FD tabs, shown once there is more than one. */
export function DestinationTabs({
  active,
  counts,
  destinations,
  onSelect,
}: {
  active: HoldingsDestination;
  counts: Record<HoldingsDestination, number>;
  destinations: readonly HoldingsDestination[];
  onSelect: (destination: HoldingsDestination) => void;
}) {
  const styles = useStyles();
  if (destinations.length < 2) return null;
  return (
    <View accessibilityRole="tablist" testID="holdings-destination-tabs" style={styles.destinationTabs}>
      {destinations.map((destination) => (
        <DestinationTab
          active={active === destination}
          key={destination}
          label={`${destinationNames[destination]} ${counts[destination]}`}
          onPress={() => onSelect(destination)}
          testID={`holdings-${destination}-tab`}
        />
      ))}
    </View>
  );
}
