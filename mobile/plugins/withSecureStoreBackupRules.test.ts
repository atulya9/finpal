import { describe, expect, it } from 'vitest'
import {
  applyBackupRuleAttributes,
  backupRulesXml,
  dataExtractionRulesXml,
} from './withSecureStoreBackupRules'

describe('withSecureStoreBackupRules', () => {
  it('excludes only SecureStore so the ledger and settings stay in OS backups', () => {
    for (const xml of [backupRulesXml(), dataExtractionRulesXml()]) {
      expect(xml).toContain('<exclude domain="sharedpref" path="SecureStore"/>')
      expect(xml).not.toContain('<include')
    }
  })

  it('covers cloud backup and device transfer on Android 12+', () => {
    const xml = dataExtractionRulesXml()
    expect(xml).toContain('<cloud-backup>')
    expect(xml).toContain('<device-transfer>')
  })

  it('points the manifest at the generated rules', () => {
    expect(applyBackupRuleAttributes({ 'android:name': '.MainApplication' })).toEqual({
      'android:name': '.MainApplication',
      'android:fullBackupContent': '@xml/finpal_backup_rules',
      'android:dataExtractionRules': '@xml/finpal_data_extraction_rules',
    })
  })
})
