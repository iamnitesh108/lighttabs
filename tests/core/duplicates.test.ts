import { describe, expect, it } from 'vitest'
import { duplicateTabs, tabsByPage } from '../../src/core/duplicates.ts'
import type { TabInfo } from '../../src/core/tab.ts'
import { FakeBrowser, testPlaceholderBase } from '../support/fakes.ts'
import { placeholderUrl } from '../../src/core/placeholder.ts'

const page = 'https://example.com/a'

/** The positions of the tabs picked to close, for tabs described in order. */
function picked(...tabs: Partial<TabInfo>[]): number[] {
  const browser = new FakeBrowser()
  const added = tabs.map((t) => browser.addTab({ url: page, ...t }))
  const ids = duplicateTabs(added).map((t) => t.id)
  return added.flatMap((t, i) => (ids.includes(t.id) ? [i] : []))
}

describe('duplicateTabs', () => {
  it('keeps the copy used last, across windows', () => {
    expect(
      picked(
        { lastAccessed: 1 },
        { lastAccessed: 3, windowId: 2 },
        { lastAccessed: 2 },
      ),
    ).toEqual([0, 2])
  })

  it('keeps one copy when all were used at the same time', () => {
    expect(picked({}, {})).toEqual([1])
  })

  it.each([
    ['another page', { url: 'https://example.com/b' }],
    ['another part after #', { url: `${page}#inbox` }],
    ['another query', { url: `${page}?q=1` }],
    ['an incognito tab', { incognito: true }],
  ])('leaves %s alone', (_name, other) => {
    expect(picked({}, other)).toEqual([])
  })

  it('leaves browser pages alone, such as several new tabs', () => {
    const url = 'chrome://newtab/'
    expect(picked({ url }, { url })).toEqual([])
  })

  it.each([
    ['pinned', { pinned: true }],
    ['playing audio', { audible: true }],
    ['in front', { active: true }],
  ])('never picks a tab that is %s, even one used earlier', (_name, kept) => {
    expect(
      picked({ lastAccessed: 9 }, { ...kept, lastAccessed: 1 }, kept),
    ).toEqual([0])
  })

  it.each([
    ['in different containers', [{ container: 'work' }, { container: '' }], []],
    ['in one container', [{ container: 'work' }, { container: 'work' }], [1]],
    [
      'whose container is unknown',
      [{ container: null }, { container: null }],
      [],
    ],
    ['next to one that is unknown', [{}, {}, { container: null }], [1]],
  ])('looks at copies %s', (_name, tabs, expected) => {
    expect(picked(...tabs)).toEqual(expected)
  })

  it('counts a suspended tab as the page it stands for', async () => {
    const browser = new FakeBrowser()
    const open = browser.addTab({ url: page, lastAccessed: 5 })
    const suspended = await browser.createTab({
      url: placeholderUrl(testPlaceholderBase, { url: page, title: 'A' }),
      active: false,
    })
    expect(duplicateTabs([open, suspended]).map((t) => t.id)).toEqual([
      suspended.id,
    ])
  })
})

/** How many tabs each page has, for tabs in these containers. */
const sizes = (...containers: (string | null)[]) => {
  const browser = new FakeBrowser()
  const tabs = containers.map((container) =>
    browser.addTab({ url: page, container }),
  )
  return [...tabsByPage(tabs).values()].map((same) => same.length)
}

describe('tabsByPage', () => {
  it('separates containers, unless one of the tabs could be in any', () => {
    expect(sizes('work', 'home', 'work')).toEqual([2, 1])
    expect(sizes('work', 'home', null)).toEqual([3])
  })
})
