import { fireEvent, render } from "@testing-library/react-native";

import { RangeSelector } from "@/src/components/common";

const options = [
  { label: "1M", testID: "range-1M", value: "1M" },
  { accessibilityLabel: "Show one year", label: "1Y", testID: "range-1Y", value: "1Y" },
] as const;

describe("RangeSelector (#864)", () => {
  it("marks the chosen range and reports a new choice", async () => {
    const onSelect = jest.fn();
    const { getByTestId } = await render(
      <RangeSelector onSelect={onSelect} options={[...options]} selected="1M" />,
    );

    expect(getByTestId("range-1M").props.accessibilityState).toMatchObject({ selected: true });
    expect(getByTestId("range-1Y").props.accessibilityState).toMatchObject({ selected: false });
    expect(getByTestId("range-1Y").props.accessibilityLabel).toBe("Show one year");
    expect(getByTestId("range-1M").props.accessibilityLabel).toBe("1M");

    await fireEvent.press(getByTestId("range-1Y"));
    expect(onSelect).toHaveBeenCalledWith("1Y");
  });
});
