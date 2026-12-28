import { describe, expect, it } from 'vitest'
import { savedMoreThanOnce } from '../../src/core/saved-duplicates.ts'
import type { SavedSession } from '../../src/core/sessions.ts'

function list(...urls: string[]): SavedSession {
  const tabs = urls.map((url, i) => ({ id: `${i}`, url, title: `Tab ${i}` }))
  return { id: urls.join(), name: '', createdAt: 0, locked: false, tabs }
}

describe('savedMoreThanOnce', () => {
  it('counts copies across lists and within one', () => {
    const lists = [list('x', 'y', 'x'), list('x', 'z'), list('z')]
    expect([...savedMoreThanOnce(lists)]).toEqual([
      ['x', 3],
      ['z', 2],
    ])
  })

  it('compares the whole address', () => {
    expect(savedMoreThanOnce([list('x', 'x#1', 'x?a')]).size).toBe(0)
  })
})
