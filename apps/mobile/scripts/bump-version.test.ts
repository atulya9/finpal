import { describe, expect, it } from 'vitest'
import { bumpVersion, bumpVersionFiles } from './bump-version.mjs'

const appConfig = {
  expo: {
    name: 'Finpal',
    version: '1.0.0',
    android: { package: 'site.finpal.app', versionCode: 1 },
    ios: { bundleIdentifier: 'site.finpal.app', buildNumber: '1' },
  },
}
const packageJson = { name: 'finpal-mobile', version: '1.0.0', private: true }

describe('bumpVersion', () => {
  it('sets both versions and increments the shared native build number without mutating inputs', () => {
    const originalApp = structuredClone(appConfig)
    const originalPackage = structuredClone(packageJson)
    const result = bumpVersion(appConfig, packageJson, '1.1.0')
    expect(result).toEqual({
      appConfig: {
        expo: {
          ...appConfig.expo,
          version: '1.1.0',
          android: { ...appConfig.expo.android, versionCode: 2 },
          ios: { ...appConfig.expo.ios, version: '1.1.0', buildNumber: '2' },
        },
      },
      packageJson: { ...packageJson, version: '1.1.0' },
    })
    expect(appConfig).toEqual(originalApp)
    expect(packageJson).toEqual(originalPackage)
  })

  it('uses the Android code as the build counter, not the previous iOS build number', () => {
    const result = bumpVersion(
      {
        expo: { android: { versionCode: 41 }, ios: { buildNumber: '100' } },
      },
      packageJson,
      '2.0.0',
    )
    expect(result.appConfig.expo.android.versionCode).toBe(42)
    expect(result.appConfig.expo.ios.buildNumber).toBe('42')
  })

  it.each([
    ['1.2.3-rc.1', '1.2.3'],
    ['1.2.3+build.2', '1.2.3'],
    ['1.2.3-rc.1+build.2', '1.2.3'],
    ['10.0.0', '10.0.0'],
  ])(
    'keeps %s for Android/tags but writes numeric ios.version %s for Apple',
    (version, iosVersion) => {
      const result = bumpVersion(appConfig, packageJson, version)
      expect(result.appConfig.expo.version).toBe(version)
      expect(result.appConfig.expo.ios.version).toBe(iosVersion)
    },
  )

  it('initializes missing native counters', () => {
    const result = bumpVersion({ expo: {} }, packageJson, '1.0.1')
    expect(result.appConfig.expo.android.versionCode).toBe(1)
    expect(result.appConfig.expo.ios.buildNumber).toBe('1')
  })

  it.each(['0.0.0', '10.20.30', '1.2.3-beta.1', '1.2.3+build.01', '1.2.3-rc.1+build.2'])(
    'accepts valid semver %s',
    (version) => {
      expect(bumpVersion(appConfig, packageJson, version).packageJson.version).toBe(version)
    },
  )

  it.each([
    '',
    'v1.2.3',
    '1.2',
    '1.2.3.4',
    '01.2.3',
    '1.02.3',
    '1.2.03',
    '1.2.3-01',
    '1.2.3-beta.01',
    '1.2.3-',
    '1.2.3+',
    ' 1.2.3',
    '1.2.3\n',
  ])('rejects invalid semver %j', (version) => {
    expect(() => bumpVersion(appConfig, packageJson, version)).toThrow('Expected a semver version')
  })

  it.each([-1, 1.5, NaN, Infinity, 2100000000])(
    'rejects invalid Android build counter %s',
    (versionCode) => {
      expect(() =>
        bumpVersion({ expo: { android: { versionCode } } }, packageJson, '1.1.0'),
      ).toThrow('expo.android.versionCode must be an integer')
    },
  )
})

const appText = `{
  "expo": {
    "name": "Finpal",
    "version": "1.0.0",
    "ios": { "supportsTablet": true, "buildNumber": "1" },
    "android": {
      "versionCode": 1,
      "permissions": ["RECEIVE_SMS", "READ_SMS"]
    },
    "experiments": { "inlineModules": { "watchedDirectories": ["modules/finpal-sms/ios-app"] } },
    "plugins": ["./plugins/withReleaseSigning"]
  }
}
`
const packageLock = {
  name: 'finpal',
  version: '0.0.0',
  lockfileVersion: 3,
  packages: {
    '': { name: 'finpal', version: '0.0.0', workspaces: ['apps/web', 'apps/mobile'] },
    'apps/mobile': { name: 'finpal-mobile', version: '1.0.0', dependencies: { expo: '~57.0.12' } },
    'apps/web': { name: 'finpal-web', version: '0.0.0' },
    'apps/mobile/node_modules/example': { version: '1.0.0', integrity: 'unchanged' },
    'node_modules/finpal-mobile': { resolved: 'apps/mobile', link: true },
  },
}
const packageText = JSON.stringify(packageJson, null, 2)
const lockText = JSON.stringify(packageLock, null, 2)

describe('bumpVersionFiles', () => {
  it('updates an existing multi-line ios.version without touching expo.version twice', () => {
    const source = `{
  "expo": {
    "version": "1.0.0",
    "ios": {
      "bundleIdentifier": "site.finpal.app",
      "infoPlist": { "UIBackgroundModes": ["fetch"] },
      "version": "1.0.0",
      "buildNumber": "1"
    },
    "android": { "versionCode": 1 }
  }
}
`
    const result = bumpVersionFiles(source, packageText, lockText, '1.3.0-rc.2')
    expect(result.appText).toBe(
      source
        .replace('"version": "1.0.0",\n    "ios"', '"version": "1.3.0-rc.2",\n    "ios"')
        .replace(
          '"version": "1.0.0",\n      "buildNumber": "1"',
          '"version": "1.3.0",\n      "buildNumber": "2"',
        )
        .replace('"versionCode": 1', '"versionCode": 2'),
    )
  })

  it('replaces only app version values, preserving inline arrays and all other formatting', () => {
    const result = bumpVersionFiles(appText, packageText, lockText, '1.1.0')
    expect(result.appText).toBe(
      appText
        .replace('"version": "1.0.0"', '"version": "1.1.0"')
        .replace('"versionCode": 1', '"versionCode": 2')
        .replace('"buildNumber": "1"', '"version": "1.1.0", "buildNumber": "2"'),
    )
    expect(JSON.parse(result.packageText)).toEqual({ ...packageJson, version: '1.1.0' })
  })

  it('updates only the apps/mobile lockfile entry, not the root or other workspaces', () => {
    const result = bumpVersionFiles(appText, packageText, lockText, '2.0.0-rc.1')
    expect(JSON.parse(result.lockText)).toEqual({
      ...packageLock,
      packages: {
        ...packageLock.packages,
        'apps/mobile': { ...packageLock.packages['apps/mobile'], version: '2.0.0-rc.1' },
      },
    })
    expect(JSON.parse(result.appText).expo.version).toBe('2.0.0-rc.1')
    expect(JSON.parse(result.appText).expo.ios.version).toBe('2.0.0')
    expect(JSON.parse(result.packageText).version).toBe('2.0.0-rc.1')
  })

  it('preserves CRLF, unusual spacing, and no trailing newline while bumping multi-digit counters', () => {
    const source = appText
      .trimEnd()
      .replaceAll('\n', '\r\n')
      .replace('"version": "1.0.0"', '"version" :   "1.0.0"')
      .replace('"versionCode": 1', '"versionCode" :  19')
      .replace('"buildNumber": "1"', '"buildNumber": "15"')
    const result = bumpVersionFiles(source, packageText, lockText, '1.2.0+build.2')
    expect(result.appText).toBe(
      source
        .replace('"1.0.0"', '"1.2.0+build.2"')
        .replace(':  19', ':  20')
        .replace('"buildNumber": "15"', '"version": "1.2.0", "buildNumber": "20"'),
    )
  })

  it('increments counters again when given the previous output', () => {
    const first = bumpVersionFiles(appText, packageText, lockText, '1.1.0')
    const second = bumpVersionFiles(first.appText, first.packageText, first.lockText, '1.2.0')
    const config = JSON.parse(second.appText).expo
    expect(config.android.versionCode).toBe(3)
    expect(config.ios.buildNumber).toBe('3')
    expect(config.ios.version).toBe('1.2.0')
    expect(JSON.parse(second.lockText).packages['apps/mobile'].version).toBe('1.2.0')
    expect(JSON.parse(second.lockText).packages[''].version).toBe('0.0.0')
  })

  it('rejects invalid semver without writing files', () => {
    expect(() => bumpVersionFiles(appText, packageText, lockText, 'v1.1.0')).toThrow(
      'Expected a semver version',
    )
  })

  it.each(['version', 'versionCode', 'buildNumber'])(
    'fails clearly for missing or ambiguous %s anchors',
    (key) => {
      expect(() =>
        bumpVersionFiles(appText.replace(`"${key}"`, '"other"'), packageText, lockText, '1.1.0'),
      ).toThrow(`Expected exactly one "${key}" field in apps/mobile/app.json`)
      const source = appText.replace('"name": "Finpal",', `"name": "Finpal", "${key}": "1",`)
      expect(() => bumpVersionFiles(source, packageText, lockText, '1.1.0')).toThrow(
        `Expected exactly one "${key}" field in apps/mobile/app.json`,
      )
    },
  )

  it('fails clearly if the lockfile has no apps/mobile workspace entry', () => {
    expect(() => bumpVersionFiles(appText, packageText, '{"packages": {"": {}}}', '1.1.0')).toThrow(
      'Expected packages["apps/mobile"] in package-lock.json',
    )
  })
})
