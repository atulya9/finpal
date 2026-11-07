import { describe, expect, it } from 'vitest'
import { SHARED_PACKAGE_NAME } from './index'

describe('@finpal/shared', () => {
  it('exports its package name', () => {
    expect(SHARED_PACKAGE_NAME).toBe('@finpal/shared')
  })
})
