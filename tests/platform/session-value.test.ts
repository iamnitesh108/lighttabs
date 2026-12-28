import { afterEach, describe, expect, it, vi } from 'vitest'
import { SessionValue } from '../../src/platform/session-value.ts'

/** storage.session with this in it; returns every write. */
function stubStorage(stored: Record<string, unknown>): unknown[] {
  const writes: unknown[] = []
  const get = async () => stored
  const set = async (items: unknown) => void writes.push(items)
  vi.stubGlobal('chrome', { storage: { session: { get, set } } })
  return writes
}

describe('SessionValue.update', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('stores the changed value', async () => {
    const writes = stubStorage({ count: 1 })
    await new SessionValue<number>('count').update((n = 0) => n + 1)
    expect(writes).toEqual([{ count: 2 }])
  })

  it('writes nothing when the value stays the same', async () => {
    const writes = stubStorage({ ids: { 1: 'work' } })
    await new SessionValue<object>('ids').update((ids = {}) => ids)
    expect(writes).toEqual([])
  })
})
