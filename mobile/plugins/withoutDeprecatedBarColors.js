const { withAndroidStyles } = require('@expo/config-plugins')

// Android 15 deprecates Window.setStatusBarColor/setNavigationBarColor and their theme attributes.
// The app is already edge-to-edge (enforced from targetSdk 35), so these items do nothing and only
// trigger Play Console's "deprecated APIs or parameters for edge-to-edge" warning. expo prebuild
// writes them into AppTheme, so strip them from every style.
const DEPRECATED_ITEMS = new Set([
  'android:statusBarColor',
  'android:navigationBarColor',
  'android:navigationBarDividerColor',
])

/**
 * @template {object} T
 * @param {T} stylesXml parsed res/values/styles.xml
 * @returns {T}
 */
function stripDeprecatedBarColors(stylesXml) {
  for (const style of stylesXml?.resources?.style ?? []) {
    if (!Array.isArray(style.item)) continue
    style.item = style.item.filter((item) => !DEPRECATED_ITEMS.has(item.$?.name))
  }
  return stylesXml
}

function withoutDeprecatedBarColors(config) {
  return withAndroidStyles(config, (config) => {
    config.modResults = stripDeprecatedBarColors(config.modResults)
    return config
  })
}

module.exports = withoutDeprecatedBarColors
module.exports.stripDeprecatedBarColors = stripDeprecatedBarColors
