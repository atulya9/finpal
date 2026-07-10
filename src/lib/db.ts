import Dexie, { type EntityTable } from 'dexie'

/** A taxpayer profile stored entirely on-device. */
export interface Profile {
  id: number
  name: string
  createdAt: string
  updatedAt: string
}

/** A saved tax calculation snapshot for a financial year. */
export interface TaxSnapshot {
  id: number
  profileId: number
  financialYear: string
  regime: 'old' | 'new'
  inputs: Record<string, unknown>
  result: Record<string, unknown>
  createdAt: string
  updatedAt: string
}

class FinpalDatabase extends Dexie {
  profiles!: EntityTable<Profile, 'id'>
  snapshots!: EntityTable<TaxSnapshot, 'id'>

  constructor() {
    super('finpal')
    this.version(1).stores({
      profiles: '++id, name, updatedAt',
      snapshots: '++id, profileId, financialYear, updatedAt',
    })
  }
}

export const db = new FinpalDatabase()
