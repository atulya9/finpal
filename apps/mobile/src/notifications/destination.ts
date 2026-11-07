import type { NotificationDestination } from './alert'

let pending: NotificationDestination | null = null
const listeners = new Set<() => void>()

export function setNotificationDestination(next: NotificationDestination): void {
  pending = next
  for (const listener of listeners) listener()
}

export function takeNotificationDestination(): NotificationDestination | null {
  const value = pending
  pending = null
  return value
}

export function subscribeNotificationDestination(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
