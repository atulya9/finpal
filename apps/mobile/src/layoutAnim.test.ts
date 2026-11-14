import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({ os: 'ios', configureNext: vi.fn() }))
vi.mock('react-native', () => ({
  Platform: {
    get OS() {
      return mocks.os
    },
  },
  LayoutAnimation: {
    configureNext: mocks.configureNext,
    Types: { easeInEaseOut: 'easeInEaseOut' },
    Properties: { opacity: 'opacity' },
  },
}))

import { animateLayout } from './layoutAnim'

describe('animateLayout', () => {
  beforeEach(() => mocks.configureNext.mockClear())

  it('animates on iOS', () => {
    mocks.os = 'ios'
    animateLayout(200)
    expect(mocks.configureNext).toHaveBeenCalledWith(expect.objectContaining({ duration: 200 }))
  })

  it('does nothing on Android, where layout animations can crash the renderer', () => {
    mocks.os = 'android'
    animateLayout()
    expect(mocks.configureNext).not.toHaveBeenCalled()
  })
})
