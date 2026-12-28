import { describe, expect, it } from 'vitest'
import {
  newSession,
  searchSessions,
  sortSessions,
  tabsWithGroups,
  withoutTabs,
  withTabsBack,
  withTabsFrom,
  withTabsReordered,
} from '../../src/core/sessions.ts'

let counter = 0
const makeId = () => `id${++counter}`

describe('newSession', () => {
  it('skips duplicate addresses when asked, and falls back to the URL as title', () => {
    const tabs = [
      { url: 'https://a.com', title: 'A' },
      { url: 'https://a.com', title: 'A again' },
      { url: 'https://b.com', title: '  ' },
    ]
    const session = newSession(tabs, { now: 5, makeId, skipDuplicates: true })
    expect(session.tabs.map((t) => [t.url, t.title])).toEqual([
      ['https://a.com', 'A'],
      ['https://b.com', 'https://b.com'],
    ])
    expect(session).toMatchObject({ createdAt: 5, locked: false, name: '' })
    expect(
      newSession(tabs, { now: 5, makeId, skipDuplicates: false }).tabs,
    ).toHaveLength(3)
  })
})

describe('lists', () => {
  const older = newSession([{ url: 'https://docs.rs', title: 'Rust docs' }], {
    now: 1,
    makeId,
    skipDuplicates: true,
  })
  const newer = newSession(
    [
      { url: 'https://go.dev/doc', title: 'Go documentation' },
      { url: 'https://news.ycombinator.com', title: 'Hacker News' },
    ],
    { now: 2, makeId, skipDuplicates: true, name: 'Reading' },
  )

  it('sort newest first', () => {
    expect(sortSessions([older, newer]).map((s) => s.createdAt)).toEqual([2, 1])
  })

  it('remove one tab', () => {
    expect(
      withoutTabs(newer, new Set([newer.tabs[0].id])).tabs.map((t) => t.title),
    ).toEqual(['Hacker News'])
  })

  it('search titles and addresses with every word, case-insensitive', () => {
    const found = searchSessions([older, newer], 'go DOC')
    expect(found).toHaveLength(1)
    expect(found[0].tabs.map((t) => t.title)).toEqual(['Go documentation'])
    expect(searchSessions([older, newer], 'ycombinator')[0].tabs).toHaveLength(
      1,
    )
    expect(searchSessions([older, newer], 'nothing-like-this')).toEqual([])
  })

  it('search list names too, keeping all of their tabs', () => {
    expect(searchSessions([older, newer], 'reading')[0].tabs).toHaveLength(2)
  })
})

describe('tab groups in lists', () => {
  const work = { title: 'Work', color: 'blue' as const, collapsed: false }

  it('keeps one saved group per browser group, in tab order', () => {
    let n = 0
    const session = newSession(
      [
        { url: 'https://a.com/', title: 'A', group: { ...work, key: 7 } },
        { url: 'https://b.com/', title: 'B' },
        { url: 'https://c.com/', title: 'C', group: { ...work, key: 7 } },
      ],
      { now: 1, makeId: () => `id${++n}`, skipDuplicates: false },
    )
    expect(session.groups).toEqual([{ id: 'id1', ...work }])
    expect(
      tabsWithGroups(session).map(({ tab, group }) => [
        tab.title,
        group?.title,
      ]),
    ).toEqual([
      ['A', 'Work'],
      ['B', undefined],
      ['C', 'Work'],
    ])
  })

  it('drops a group when its last tab is removed', () => {
    let n = 0
    const session = newSession(
      [{ url: 'https://a.com/', title: 'A', group: { ...work, key: 1 } }],
      { now: 1, makeId: () => `id${++n}`, skipDuplicates: false },
    )
    expect(withoutTabs(session, new Set([session.tabs[0].id])).groups).toEqual(
      [],
    )
  })
})

describe('withTabsBack', () => {
  const work = {
    key: 1,
    title: 'Work',
    color: 'blue',
    collapsed: false,
  } as const
  const list = newSession(
    [
      { url: 'https://a.com', title: 'A', group: work },
      { url: 'https://b.com', title: 'B' },
      { url: 'https://c.com', title: 'C' },
    ],
    { now: 1, makeId, skipDuplicates: false },
  )
  const [a, b, c] = list.tabs.map((t) => t.id)

  it('undoes a removal: same places, same groups', () => {
    const removed = withoutTabs(list, new Set([a, c]))
    expect(removed.groups).toEqual([])
    expect(withTabsBack(removed, { list, tabIds: [a, c] })).toEqual(list)
  })

  it('keeps a tab added since, with its group', () => {
    const news = {
      id: 'n',
      title: 'News',
      color: 'red',
      collapsed: true,
    } as const
    const later = withoutTabs(list, new Set([a]))
    later.tabs.push({ id: 'new', url: 'https://d.com', title: 'D', group: 'n' })
    later.groups!.push(news)
    const back = withTabsBack(later, { list, tabIds: [a] })
    expect(back.tabs.map((t) => t.title)).toEqual(['A', 'B', 'C', 'D'])
    expect(back.groups).toEqual([...list.groups!, news])
  })

  it('keeps what changed since', () => {
    const later = { ...withoutTabs(list, new Set([a, b])), name: 'New name' }
    const back = withTabsBack(later, { list, tabIds: [a] })
    expect(back.name).toBe('New name')
    expect(back.tabs.map((t) => t.title)).toEqual(['A', 'C'])
  })
})

const save = (...tabs: Parameters<typeof newSession>[0]) =>
  newSession(tabs, { now: 1, makeId, skipDuplicates: false })

describe('withTabsFrom', () => {
  const work = {
    key: 1,
    title: 'Work',
    color: 'blue',
    collapsed: false,
  } as const
  const source = save(
    { url: 'https://a.com', title: 'A', group: work },
    { url: 'https://b.com', title: 'B', group: work },
    { url: 'https://c.com', title: 'C' },
  )
  const target = save({ url: 'https://d.com', title: 'D' })
  const [a, b, c] = source.tabs.map((t) => t.id)
  const titles = (tabIds: string[]) => {
    const { session, addedIds } = withTabsFrom(
      target,
      source,
      new Set(tabIds),
      null,
      makeId,
    )
    expect(session.tabs.slice(1).map((t) => t.id)).toEqual(addedIds)
    return tabsWithGroups(session).map(({ tab, group }) =>
      group ? `${tab.title} in ${group.title}` : tab.title,
    )
  }

  it('adds them at the end, with groups that come along whole', () => {
    expect(titles([c, a, b])).toEqual(['D', 'A in Work', 'B in Work', 'C'])
  })

  it('leaves a group behind if some of its tabs stay', () => {
    expect(titles([a])).toEqual(['D', 'A'])
  })
})

describe('withTabsReordered', () => {
  const work = {
    key: 1,
    title: 'Work',
    color: 'blue',
    collapsed: false,
  } as const
  const list = save(
    { url: 'https://a.com', title: 'A' },
    { url: 'https://b.com', title: 'B' },
    { url: 'https://x.com', title: 'X', group: work },
    { url: 'https://y.com', title: 'Y', group: work },
    { url: 'https://c.com', title: 'C' },
  )
  const id = (title: string) => list.tabs.find((t) => t.title === title)!.id

  it.each([
    ['A', 'after', 'B', 'B A [X] [Y] C'],
    ['C', 'before', 'A', 'C A B [X] [Y]'],
    ['A', 'after', 'C', 'B [X] [Y] C A'],
    // Into the group, within it, at its edge, and out of it.
    ['A', 'after', 'X', 'B [X] [A] [Y] C'],
    ['Y', 'before', 'X', 'A B [Y] [X] C'],
    ['A', 'before', 'X', 'B A [X] [Y] C'],
    ['X', 'after', 'A', 'A X B [Y] C'],
  ])('moves %s %s %s: %s', (moved, side, beside, expected) => {
    const place = { tabId: id(beside), after: side === 'after' }
    const after = withTabsReordered(list, new Set([id(moved)]), place)
    expect(
      tabsWithGroups(after)
        .map(({ tab, group }) => (group ? `[${tab.title}]` : tab.title))
        .join(' '),
    ).toBe(expected)
  })
})
