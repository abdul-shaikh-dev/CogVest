import appConfig from "../../../app.json";

const { patchAdvanceTextWidth } = require("../../../plugins/withAdvanceTextWidth");

describe("Android 15 text line breaking", () => {
  const createStyles = () => ({ resources: { style: [
    { $: { name: "AppTheme", parent: "Theme.AppCompat.DayNight.NoActionBar" }, item: [
      { $: { name: "colorPrimary" }, _: "@color/colorPrimary" },
    ] },
    { $: { name: "Theme.App.SplashScreen" }, item: [] },
  ] } });

  it("gives every TextView advance-based line breaking, once", () => {
    const result = patchAdvanceTextWidth(createStyles());
    expect(result.resources.style[0].item).toEqual([
      { $: { name: "colorPrimary" }, _: "@color/colorPrimary" },
      { $: { name: "android:textViewStyle" }, _: "@style/CogVestTextView" },
    ]);
    expect(result.resources.style[2]).toEqual({
      $: { name: "CogVestTextView", parent: "@android:style/Widget.Material.TextView" },
      item: [{ $: { name: "android:useBoundsForWidth", "tools:targetApi": "35" }, _: "false" }],
    });
    const once = JSON.stringify(result);
    expect(JSON.stringify(patchAdvanceTextWidth(result))).toBe(once);
    expect(appConfig.expo.plugins).toContain("./plugins/withAdvanceTextWidth");
  });

  it("fails closed if the generated theme changes", () => {
    expect(() => patchAdvanceTextWidth({ resources: {} })).toThrow("AppTheme missing");
  });
});
