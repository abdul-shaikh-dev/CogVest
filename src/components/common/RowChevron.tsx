import { Ionicons } from "@expo/vector-icons";

import { useTheme } from "@/src/theme";

/**
 * The chevron for rows, pickers and steppers (DESIGN.md §4 Icons and chevrons,
 * #865). Decorative: the control around it carries the label.
 */
export function RowChevron({
  direction = "forward",
  size = 20,
}: {
  direction?: "back" | "down" | "forward" | "up";
  size?: number;
}) {
  const { colors } = useTheme();
  return (
    <Ionicons
      accessible={false}
      color={colors.text.secondary}
      importantForAccessibility="no-hide-descendants"
      name={`chevron-${direction}`}
      size={size}
    />
  );
}
