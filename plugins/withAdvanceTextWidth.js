const { withAndroidStyles } = require("expo/config-plugins");

/**
 * Android 15 text clipping (react-native#58280, fixed upstream in dcdb52b, not
 * in RN 0.88). An app that targets API 35+ gets bounds-based line breaking in
 * every TextView, while React Native measures text by glyph advances. When a
 * line's ink is a hair wider than its advances, the last word wraps onto a
 * line outside the measured height: its space stays, but it is never drawn.
 *
 * React Native renders with prebuilt native code, so instead of patching it
 * this turns the platform default off in the app theme. TextView reads the
 * attribute only on API 35+, where it restores advance-based breaking.
 * Drop this once React Native ships the fix.
 */
const textStyleName = "CogVestTextView";

function patchAdvanceTextWidth(styles) {
  const all = styles.resources.style ?? [];
  const theme = all.find((style) => style.$.name === "AppTheme");
  if (!theme) throw new Error("AppTheme missing; review Android text integration.");
  theme.item = (theme.item ?? []).filter((item) => item.$.name !== "android:textViewStyle");
  theme.item.push({ $: { name: "android:textViewStyle" }, _: `@style/${textStyleName}` });
  styles.resources.style = [
    ...all.filter((style) => style.$.name !== textStyleName),
    {
      $: { name: textStyleName, parent: "@android:style/Widget.Material.TextView" },
      item: [{ $: { name: "android:useBoundsForWidth", "tools:targetApi": "35" }, _: "false" }],
    },
  ];
  return styles;
}

module.exports = (config) => withAndroidStyles(config, (mod) => {
  mod.modResults = patchAdvanceTextWidth(mod.modResults);
  return mod;
});
module.exports.patchAdvanceTextWidth = patchAdvanceTextWidth;
