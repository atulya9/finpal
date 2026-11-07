import { describe, expect, it } from 'vitest'
import { createAutosaver } from './editorAutosave'

type Row = { amount: number; note: string }

function setup(base: Row = { amount: 100, note: '' }) {
  let draft: Row | null = { ...base }
  const saves: Row[] = []
  let fail = false
  let release: (() => void) | null = null
  let hold = false
  const saver = createAutosaver<Row>(base, {
    getCurrent: () => draft && { ...draft },
    hasChanges: (a, b) => a.amount !== b.amount || a.note !== b.note,
    save: async (row) => {
      if (hold)
        await new Promise<void>((resolve) => {
          release = resolve
        })
      if (fail) throw new Error('disk full')
      saves.push(row)
    },
  })
  return {
    saver,
    saves,
    edit(patch: Partial<Row> | null) {
      draft = patch && { ...(draft ?? base), ...patch }
      saver.markDirty()
    },
    failSaves(value: boolean) {
      fail = value
    },
    holdSaves() {
      hold = true
    },
    releaseSave() {
      hold = false
      release?.()
    },
  }
}

describe('createAutosaver', () => {
  it('keeps saving after a flush that had nothing to write', async () => {
    const t = setup()
    expect(await t.saver.flush()).toBe(true)
    t.edit({ note: 'Lunch' })
    expect(await t.saver.flush()).toBe(true)
    t.edit({ note: 'Dinner' })
    expect(await t.saver.flush()).toBe(true)
    expect(t.saves.map((row) => row.note)).toEqual(['Lunch', 'Dinner'])
  })

  it('coalesces edits made during a write into one more pass with the latest draft', async () => {
    const t = setup()
    t.holdSaves()
    t.edit({ note: 'A' })
    const first = t.saver.flush()
    await Promise.resolve()
    await Promise.resolve()
    t.edit({ note: 'B' })
    void t.saver.flush()
    t.edit({ note: 'C' })
    const last = t.saver.flush()
    expect(last).toBe(first)
    t.releaseSave()
    await new Promise((resolve) => setTimeout(resolve, 0))
    t.releaseSave()
    expect(await last).toBe(true)
    expect(t.saves.map((row) => row.note)).toEqual(['A', 'C'])
  })

  it('a flush right after a pass ends starts a new pass', async () => {
    const t = setup()
    t.edit({ note: 'A' })
    await t.saver.flush()
    t.edit({ note: 'B' })
    expect(await t.saver.flush()).toBe(true)
    expect(t.saves.at(-1)?.note).toBe('B')
  })

  it('reports failure and retries the latest draft on the next flush', async () => {
    const t = setup()
    t.failSaves(true)
    t.edit({ note: 'A' })
    expect(await t.saver.flush()).toBe(false)
    expect(t.saver.hasSaved).toBe(false)
    t.failSaves(false)
    expect(await t.saver.flush()).toBe(true)
    expect(t.saves.map((row) => row.note)).toEqual(['A'])
    expect(t.saver.hasSaved).toBe(true)
  })

  it('reports an unwritable draft as not saved', async () => {
    const t = setup()
    t.edit(null)
    expect(await t.saver.flush()).toBe(false)
    expect(t.saves).toEqual([])
  })

  it('treats a draft equal to the last save as clean', async () => {
    const t = setup()
    t.edit({ note: 'A' })
    await t.saver.flush()
    t.edit({ note: 'A' })
    expect(await t.saver.flush()).toBe(true)
    expect(t.saves).toHaveLength(1)
  })

  it('discard drops pending work; reset forgets saves', async () => {
    const t = setup()
    t.edit({ note: 'A' })
    await t.saver.discard()
    expect(await t.saver.flush()).toBe(true)
    expect(t.saves).toEqual([])
    t.edit({ note: 'B' })
    await t.saver.flush()
    t.saver.reset({ amount: 100, note: 'B' })
    expect(t.saver.hasSaved).toBe(false)
  })
})
