const { withAppBuildGradle } = require('@expo/config-plugins')

const marker = '// @finpal/release-signing'

/** @param {string} gradleText */
function applyReleaseSigning(gradleText) {
  if (gradleText.includes(marker)) return gradleText

  const signingConfigs = /^([ \t]*)signingConfigs[ \t]*\{/m
  const releaseSigning =
    /(\bbuildTypes\s*\{[\s\S]*?\brelease\s*\{[^{}]*?\bsigningConfig\s+)signingConfigs\.debug\b/
  const match = signingConfigs.exec(gradleText)
  if (!match || !releaseSigning.test(gradleText)) {
    throw new Error(
      'withReleaseSigning: expected Expo signingConfigs and buildTypes.release signingConfig signingConfigs.debug anchors in android/app/build.gradle',
    )
  }

  const indent = match[1]
  const newline = gradleText.includes('\r\n') ? '\r\n' : '\n'
  const releaseBlock = [
    marker,
    'release {',
    "    def uploadStoreFile = findProperty('FINPAL_UPLOAD_STORE_FILE') ?: System.getenv('FINPAL_UPLOAD_STORE_FILE')",
    '    if (uploadStoreFile) {',
    '        storeFile file(uploadStoreFile)',
    "        storePassword(findProperty('FINPAL_UPLOAD_STORE_PASSWORD') ?: System.getenv('FINPAL_UPLOAD_STORE_PASSWORD'))",
    "        keyAlias(findProperty('FINPAL_UPLOAD_KEY_ALIAS') ?: System.getenv('FINPAL_UPLOAD_KEY_ALIAS'))",
    "        keyPassword(findProperty('FINPAL_UPLOAD_KEY_PASSWORD') ?: System.getenv('FINPAL_UPLOAD_KEY_PASSWORD'))",
    '    }',
    '}',
  ]
    .map((line) => `${indent}    ${line}`)
    .join(newline)

  return gradleText
    .replace(
      releaseSigning,
      "$1((findProperty('FINPAL_UPLOAD_STORE_FILE') ?: System.getenv('FINPAL_UPLOAD_STORE_FILE')) ? signingConfigs.release : signingConfigs.debug)",
    )
    .replace(signingConfigs, (anchor) => `${anchor}${newline}${releaseBlock}`)
}

function withReleaseSigning(config) {
  return withAppBuildGradle(config, (config) => {
    if (config.modResults.language !== 'groovy') {
      throw new Error('withReleaseSigning: expected a Groovy android/app/build.gradle')
    }
    config.modResults.contents = applyReleaseSigning(config.modResults.contents)
    return config
  })
}

module.exports = withReleaseSigning
module.exports.applyReleaseSigning = applyReleaseSigning
