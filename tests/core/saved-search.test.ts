import { describe, expect, it } from 'vitest'
import { searchSavedTabs } from '../../src/core/saved-search.ts'
import type { SavedSession } from '../../src/core/sessions.ts'

function list(id: string, createdAt: number, titles: string[]): SavedSession {
  const tabs = titles.map((title, i) => ({
    id: `${i}`,
    url: `https://${title.replaceAll(' ', '-')}.example/`,
    title,
  }))
  return { id, name: '', createdAt, locked: false, tabs }
}

const found = (lists: SavedSession[], word: string, skip: string[] = []) =>
  searchSavedTabs(lists, [word], new Set(skip)).map(
    (m) => `${m.list.id}: ${m.tab.title}`,
  )

describe('searchSavedTabs', () => {
  it('puts the best matches first, then the newest', () => {
    const lists = [
      list('old', 1, ['rust', 'cooking']),
      list('new', 2, ['the rust book', 'rust news']),
    ]
    expect(found(lists, 'rust')).toEqual([
      'new: rust news',
      'old: rust',
      'new: the rust book',
    ])
  })

  it('shows a page saved more than once only once, from its newest list', () => {
    const lists = [list('old', 1, ['rust']), list('new', 2, ['rust', 'rust'])]
    expect(found(lists, 'rust')).toEqual(['new: rust'])
  })

  it('leaves out the addresses to skip', () => {
    const lists = [list('a', 1, ['rust', 'rust news'])]
    expect(found(lists, 'rust', ['https://rust.example/'])).toEqual([
      'a: rust news',
    ])
  })
})
