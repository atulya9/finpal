import { describe, expect, it } from 'vitest'
import { sha256Hex, smsIdentity } from './identity'

describe('smsIdentity', () => {
  it('matches SHA-256 from Node crypto', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(smsIdentity('VM-HDFCBK-S', 'Hello', 1000)).toBe(
      'sms:f1e87f835a69bb9abb95a722b38334eedf9e215e012ed101433602c6febd22f3',
    )
  })

  it('ignores sender case and fractional time', () => {
    expect(smsIdentity(' vm-hdfcbk-s ', 'Hello', 1000.9)).toBe(
      smsIdentity('VM-HDFCBK-S', 'Hello', 1000),
    )
  })
})
