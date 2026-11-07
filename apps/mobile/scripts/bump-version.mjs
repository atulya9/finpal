import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** Workspace path of the app in the repository-root `package-lock.json`. */
export const MOBILE_LOCK_KEY = 'apps/mobile'

/**
 * Sets `expo.version` to the full semver and `ios.version` to its numeric MAJOR.MINOR.PATCH core,
 * because Apple rejects prerelease/build suffixes in CFBundleShortVersionString.
 *
 * @param {{ expo: { version?: string, android?: { versionCode?: number }, ios?: { version?: string, buildNumber?: string } } }} appConfig
 * @param {{ version: string }} packageJson
 * @param {string} version
 */
export function bumpVersion(appConfig, packageJson, version) {
  const semver =
    /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/
  const match = typeof version === 'string' && semver.exec(version)
  if (!match || match[4]?.split('.').some((part) => /^0\d+$/.test(part))) {
    throw new Error('Expected a semver version such as 1.1.0 (without a v prefix)')
  }

  const currentCode = appConfig.expo.android?.versionCode ?? 0
  if (!Number.isInteger(currentCode) || currentCode < 0 || currentCode >= 2100000000) {
    throw new Error('expo.android.versionCode must be an integer from 0 to 2099999999')
  }
  const versionCode = currentCode + 1
  const iosVersion = `${match[1]}.${match[2]}.${match[3]}`
  return {
    appConfig: {
      ...appConfig,
      expo: {
        ...appConfig.expo,
        version,
        android: { ...appConfig.expo.android, versionCode },
        ios: { ...appConfig.expo.ios, version: iosVersion, buildNumber: String(versionCode) },
      },
    },
    packageJson: { ...packageJson, version },
  }
}

/**
 * @param {string} appText
 * @param {string} packageText
 * @param {string} lockText
 * @param {string} version
 */
export function bumpVersionFiles(appText, packageText, lockText, version) {
  const result = bumpVersion(JSON.parse(appText), JSON.parse(packageText), version)
  const packageLock = JSON.parse(lockText)
  // The app is the `apps/mobile` workspace in the repository-root lockfile. Only its own
  // entry changes; the root package (`finpal`) keeps its version.
  if (!packageLock.packages?.[MOBILE_LOCK_KEY]) {
    throw new Error(`Expected packages["${MOBILE_LOCK_KEY}"] in package-lock.json`)
  }
  packageLock.packages[MOBILE_LOCK_KEY].version = version

  const values = {
    version,
    versionCode: result.appConfig.expo.android.versionCode,
    buildNumber: result.appConfig.expo.ios.buildNumber,
  }
  // Replace only these values so inline arrays, whitespace, and line endings stay intact.
  // `ios.version` shares its key with `expo.version`, so the ios object is edited separately.
  const [iosStart, iosEnd] = objectSpan(appText, 'ios')
  let before = appText.slice(0, iosStart)
  let ios = appText.slice(iosStart, iosEnd)
  let after = appText.slice(iosEnd)
  for (const [key, value] of Object.entries(values)) {
    const pattern = valuePattern(key)
    let replacements = 0
    const replace = (text) =>
      text.replace(pattern, (_match, prefix) => {
        replacements += 1
        return `${prefix}${JSON.stringify(value)}`
      })
    before = replace(before)
    if (key !== 'version') ios = replace(ios)
    after = replace(after)
    if (replacements !== 1) {
      throw new Error(`Expected exactly one "${key}" field in apps/mobile/app.json`)
    }
  }
  const iosVersion = JSON.stringify(result.appConfig.expo.ios.version)
  const iosVersionMatches = ios.match(valuePattern('version'))?.length ?? 0
  if (iosVersionMatches > 1)
    throw new Error('Expected at most one "ios.version" field in apps/mobile/app.json')
  ios =
    iosVersionMatches === 1
      ? ios.replace(valuePattern('version'), (_match, prefix) => `${prefix}${iosVersion}`)
      : ios.replace(
          /(\s*)"buildNumber"/,
          (_match, space) => `${space}"version": ${iosVersion},${space}"buildNumber"`,
        )
  appText = before + ios + after

  return {
    appText,
    packageText: `${JSON.stringify(result.packageJson, null, 2)}\n`,
    lockText: `${JSON.stringify(packageLock, null, 2)}\n`,
  }
}

/** @param {string} key */
function valuePattern(key) {
  return new RegExp(String.raw`("${key}"\s*:\s*)(?:"(?:[^"\\]|\\.)*"|\d+)`, 'g')
}

/**
 * Character range of the body of the `"key": { … }` object (the first one in the text).
 * @param {string} text
 * @param {string} key
 */
function objectSpan(text, key) {
  const open = new RegExp(String.raw`"${key}"\s*:\s*\{`).exec(text)
  if (!open) throw new Error(`Expected an "${key}" object in apps/mobile/app.json`)
  const start = open.index + open[0].length
  let depth = 1
  for (let i = start; i < text.length; i += 1) {
    const ch = text[i]
    if (ch === '"') {
      for (i += 1; i < text.length && text[i] !== '"'; i += 1) if (text[i] === '\\') i += 1
    } else if (ch === '{') depth += 1
    else if (ch === '}' && (depth -= 1) === 0) return [start, i]
  }
  throw new Error(`Unterminated "${key}" object in apps/mobile/app.json`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    if (process.argv.length !== 3) {
      throw new Error('Usage: node apps/mobile/scripts/bump-version.mjs <semver>')
    }
    const appPath = new URL('../app.json', import.meta.url)
    const packagePath = new URL('../package.json', import.meta.url)
    const lockPath = new URL('../../../package-lock.json', import.meta.url)
    const result = bumpVersionFiles(
      readFileSync(appPath, 'utf8'),
      readFileSync(packagePath, 'utf8'),
      readFileSync(lockPath, 'utf8'),
      process.argv[2],
    )
    writeFileSync(appPath, result.appText)
    writeFileSync(packagePath, result.packageText)
    writeFileSync(lockPath, result.lockText)
    console.log(
      `Version ${process.argv[2]}, build ${JSON.parse(result.appText).expo.android.versionCode}`,
    )
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 1
  }
}
