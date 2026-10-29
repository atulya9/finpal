import { beforeEach, describe, expect, it, vi } from 'vitest'

const cancelled: number[] = []
vi.mock('./native', () => ({
  cancelNativeNotification: async (id: number) => {
    cancelled.push(id)
  },
}))

const { dismissLivePreview, notifyLiveBooking, setLiveNotifier } = await import('./liveHook')
const { transactionNotificationId } = await import('./alert')

describe('live booking alerts', () => {
  beforeEach(() => {
    cancelled.length = 0
    setLiveNotifier(null)
  })

  it('keeps the card when the parsed alert replaced the preview', async () => {
    setLiveNotifier(async () => true)
    await notifyLiveBooking('sms:a')
    expect(cancelled).toEqual([])
  })

  it('drops the preview of a second text attached to an earlier row', async () => {
    setLiveNotifier(async () => false)
    await notifyLiveBooking('sms:b')
    expect(cancelled).toEqual([transactionNotificationId('sms:b')])
  })

  it('drops the preview when the alert fails', async () => {
    setLiveNotifier(async () => {
      throw new Error('db')
    })
    await notifyLiveBooking('sms:c')
    expect(cancelled).toEqual([transactionNotificationId('sms:c')])
  })

  it('drops the preview of a text that was not booked', async () => {
    await dismissLivePreview('sms:d')
    expect(cancelled).toEqual([transactionNotificationId('sms:d')])
  })
})
