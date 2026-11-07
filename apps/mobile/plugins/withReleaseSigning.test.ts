import { describe, expect, it } from 'vitest'
import { applyReleaseSigning } from './withReleaseSigning'

// Stock Expo SDK 57 signingConfigs/buildTypes section.
const fixture = `android {
    signingConfigs {
        debug {
            storeFile file('debug.keystore')
            storePassword 'android'
            keyAlias 'androiddebugkey'
            keyPassword 'android'
        }
    }
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
        release {
            // Caution! In production, you need to generate your own keystore file.
            // see https://reactnative.dev/docs/signed-apk-android.
            signingConfig signingConfigs.debug
            def enableShrinkResources = findProperty('android.enableShrinkResourcesInReleaseBuilds') ?: 'false'
            shrinkResources enableShrinkResources.toBoolean()
            minifyEnabled enableMinifyInReleaseBuilds
            proguardFiles getDefaultProguardFile("proguard-android.txt"), "proguard-rules.pro"
            def enablePngCrunchInRelease = findProperty('android.enablePngCrunchInReleaseBuilds') ?: 'true'
            crunchPngs enablePngCrunchInRelease.toBoolean()
        }
    }
}
`

describe('applyReleaseSigning', () => {
  it('adds release signing using Gradle properties with environment fallbacks', () => {
    const result = applyReleaseSigning(fixture)
    expect(result).toContain(
      'signingConfigs {\n        // @finpal/release-signing\n        release {',
    )
    for (const name of ['STORE_FILE', 'STORE_PASSWORD', 'KEY_ALIAS', 'KEY_PASSWORD']) {
      expect(result).toContain(
        `findProperty('FINPAL_UPLOAD_${name}') ?: System.getenv('FINPAL_UPLOAD_${name}')`,
      )
    }
    expect(result).toContain(
      'if (uploadStoreFile) {\n                storeFile file(uploadStoreFile)',
    )
    expect(result).toContain("storePassword(findProperty('FINPAL_UPLOAD_STORE_PASSWORD')")
    expect(result).toContain("keyAlias(findProperty('FINPAL_UPLOAD_KEY_ALIAS')")
    expect(result).toContain("keyPassword(findProperty('FINPAL_UPLOAD_KEY_PASSWORD')")
    expect(result).toContain("storeFile file('debug.keystore')")
  })

  it('switches only the release buildType to conditional signing', () => {
    const result = applyReleaseSigning(fixture)
    expect(result).toContain(
      "signingConfig ((findProperty('FINPAL_UPLOAD_STORE_FILE') ?: System.getenv('FINPAL_UPLOAD_STORE_FILE')) ? signingConfigs.release : signingConfigs.debug)",
    )
    expect(result).toContain('debug {\n            signingConfig signingConfigs.debug\n        }')
    expect(result).toContain('minifyEnabled enableMinifyInReleaseBuilds')
  })

  it('is idempotent', () => {
    const once = applyReleaseSigning(fixture)
    expect(applyReleaseSigning(once)).toBe(once)
    expect(once.match(/\/\/ @finpal\/release-signing/g)).toHaveLength(1)
  })

  it('preserves CRLF line endings', () => {
    const result = applyReleaseSigning(fixture.replaceAll('\n', '\r\n'))
    expect(result.replaceAll('\r\n', '')).not.toContain('\n')
    expect(applyReleaseSigning(result)).toBe(result)
  })

  it.each([
    '',
    fixture.replace('signingConfigs {', 'otherConfigs {'),
    fixture.replace('buildTypes {', 'otherTypes {'),
    fixture.replace('        release {', '        production {'),
    fixture.replaceAll('signingConfig signingConfigs.debug', 'signingConfig signingConfigs.other'),
  ])('fails clearly when expected anchors are missing (%#)', (source) => {
    expect(() => applyReleaseSigning(source)).toThrow(
      'withReleaseSigning: expected Expo signingConfigs and buildTypes.release signingConfig signingConfigs.debug anchors',
    )
  })
})
