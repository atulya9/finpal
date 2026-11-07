import { describe, expect, it } from 'vitest'
import { SHARED_PACKAGE_NAME } from '@finpal/shared'

describe('@finpal/shared workspace link', () => {
  it('resolves the shared package from this app', () => {
    expect(SHARED_PACKAGE_NAME).toBe('@finpal/shared')
  })
})
