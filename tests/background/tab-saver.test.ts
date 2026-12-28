import { describe, expect, it } from 'vitest'
import { Pages } from '../../src/background/pages.ts'
import { TabSaver } from '../../src/background/tab-saver.ts'
import type { SavedSession } from '../../src/core/sessions.ts'
import type { Settings } from '../../src/core/settings.ts'
import {
  Clock,
  FakeBrowser,
  MemorySessions,
  MemorySettings,
} from '../support/fakes.ts'

const origin = 'chrome-extension://abc/'
const savedPage = `${origin}ui/saved/saved.html`

function setup(settings: Partial<Settings> = {}) {
  const clock = new Clock()
  const browser = new FakeBrowser()
  const sessions = new MemorySessions()
  const store = new MemorySettings(settings)
  let n = 0
  const saver = new TabSaver({
    browser,
    sessions,
    settings: store,
    pages: new Pages(browser, origin),
    now: clock.now,
    makeId: () => `id${++n}`,
  })
  return { clock, browser, sessions, saver }
}

describe('saving', () => {
  it("saves a window's tabs, keeps pinned ones, and opens the saved page before closing", async () => {
    const { browser, sessions, saver } = setup()
    browser.addTab({ url: 'https://pinned.com/', pinned: true })
    browser.addTab({ url: 'https://a.com/', title: 'A', active: true })
    browser.addTab({ url: 'https://a.com/', title: 'A copy' })
    browser.addTab({ url: 'chrome://newtab/' })
    browser.addTab({ url: `${origin}ui/options/options.html` })
    browser.addTab({ url: 'https://other-window.com/', windowId: 2 })

    expect(await saver.saveWindow(1)).toBe(1) // the duplicate is skipped
    const [session] = await sessions.list()
    expect(session.tabs.map((t) => t.url)).toEqual(['https://a.com/'])

    const left = browser.tabs.map((t) => t.url)
    expect(left).toEqual([
      'https://pinned.com/',
      `${origin}ui/options/options.html`,
      'https://other-window.com/',
      savedPage,
    ])
  })

  it('keeps the window open with a blank tab when the saved page is turned off', async () => {
    const { browser, saver } = setup({ openSavedPageAfterSaving: false })
    browser.addTab({ url: 'https://a.com/', active: true })
    await saver.saveWindow(1)
    expect(browser.tabs.map((t) => t.url)).toEqual(['about:blank'])
  })

  it('refuses when there is nothing to save', async () => {
    const { browser, saver } = setup()
    browser.addTab({ url: 'chrome://newtab/', active: true })
    await expect(saver.saveWindow(1)).rejects.toThrow('no tabs to save')
  })
})

async function saved(settings: Partial<Settings> = {}) {
  const ctx = setup(settings)
  ctx.browser.addTab({ url: 'https://keep.com/', active: true, pinned: true })
  ctx.browser.addTab({ url: 'https://a.com/' })
  ctx.browser.addTab({ url: 'https://b.com/' })
  await ctx.saver.saveWindow(1)
  const [session] = await ctx.sessions.list()
  return { ...ctx, session }
}

describe('restoring', () => {
  it('reopens every tab as a suspended-tab page, then removes the list', async () => {
    const { browser, sessions, saver, session } = await saved()
    await saver.restoreSession(session.id, 1, false)
    const restored = browser.tabs.filter((t) =>
      ['https://a.com/', 'https://b.com/'].includes(t.url),
    )
    expect(restored).toHaveLength(2)
    expect(restored.every((t) => t.placeholder)).toBe(true)
    expect(restored.map((t) => t.title)).toEqual(
      session.tabs.map((t) => t.title),
    )
    expect(await sessions.list()).toEqual([])
  })

  it("discards them instead with the browser's own discarding", async () => {
    const { browser, saver, session } = await saved({ clickToLoad: false })
    await saver.restoreSession(session.id, 1, false)
    const restored = browser.tabs.filter((t) =>
      ['https://a.com/', 'https://b.com/'].includes(t.url),
    )
    expect(restored.every((t) => t.discarded && !t.placeholder)).toBe(true)
  })

  it('loads them normally when asked, and keeps locked lists', async () => {
    const { browser, sessions, saver, session } = await saved({
      restoreWithoutLoading: false,
    })
    await saver.lockSession(session.id, true)
    await saver.restoreSession(session.id, 1, false)
    expect(
      browser.tabs.filter((t) => t.url === 'https://a.com/')[0].discarded,
    ).toBe(false)
    expect(await sessions.list()).toHaveLength(1)
  })

  it('opens a list in a new window', async () => {
    const { browser, saver, session } = await saved()
    await saver.restoreSession(session.id, 1, true)
    const newWindow = browser.tabs.filter((t) => t.windowId === 2)
    expect(newWindow.map((t) => t.url)).toEqual([
      'https://a.com/',
      'https://b.com/',
    ])
  })

  it('restores one tab and takes it off the list', async () => {
    const { sessions, saver, session } = await saved()
    await saver.restoreTab(session.id, session.tabs[0].id, 1, true)
    expect((await sessions.get(session.id))!.tabs.map((t) => t.url)).toEqual([
      'https://b.com/',
    ])
  })

  it('protects locked lists from deletion', async () => {
    const { saver, session } = await saved()
    await saver.lockSession(session.id, true)
    await expect(saver.deleteSession(session.id)).rejects.toThrow('Unlock')
  })
})

/** Lists a, b; c; and d, which is locked. */
async function threeLists() {
  const ctx = setup()
  for (const text of ['https://a.com/\nhttps://b.com/', 'https://c.com/'])
    await ctx.saver.import(text)
  await ctx.saver.import('https://d.com/')
  const before = await ctx.sessions.list()
  await ctx.saver.lockSession(before[2].id, true)
  const tabs = before.flatMap((s) =>
    s.tabs.map((t) => ({ sessionId: s.id, tabId: t.id })),
  )
  return { ...ctx, before: await ctx.sessions.list(), tabs }
}
const urls = (sessions: SavedSession[]) =>
  sessions.map((s) => s.tabs.map((t) => t.url))

describe('removing several saved tabs', () => {
  it('removes them, lists left empty too, but nothing from locked lists', async () => {
    const { sessions, saver, tabs } = await threeLists()
    await saver.removeTabs(tabs.slice(1))
    expect(urls(await sessions.list())).toEqual([
      ['https://a.com/'],
      ['https://d.com/'],
    ])
  })

  it('can be undone', async () => {
    const { sessions, saver, before, tabs } = await threeLists()
    await saver.putBack(await saver.removeTabs(tabs))
    const after = await sessions.list()
    expect(after).toHaveLength(3)
    expect(after).toEqual(expect.arrayContaining(before))
  })

  it("doesn't bring back a list deleted since", async () => {
    const { sessions, saver, before, tabs } = await threeLists()
    const removed = await saver.removeTabs(tabs.slice(0, 1))
    await saver.deleteSession(before[0].id)
    await saver.putBack(removed)
    expect(await sessions.get(before[0].id)).toBeNull()
  })
})

describe('moving saved tabs', () => {
  it('moves them to the end of the other list, and back', async () => {
    const { sessions, saver, before } = await threeLists()
    const [ab, c] = before
    const moved = await saver.moveTabs(ab.id, [ab.tabs[0].id], c.id, null)
    expect(urls(await sessions.list())).toEqual([
      ['https://b.com/'],
      ['https://c.com/', 'https://a.com/'],
      ['https://d.com/'],
    ])
    await saver.moveBack(moved)
    expect(await sessions.list()).toEqual(before)
  })

  it('moves them beside a tab, in another list or their own, and back', async () => {
    const { sessions, saver, before } = await threeLists()
    const [ab, c] = before
    const [a, b] = ab.tabs.map((t) => t.id)
    const beforeC = { tabId: c.tabs[0].id, after: false }
    const first = await saver.moveTabs(ab.id, [a], c.id, beforeC)
    expect(urls(await sessions.list())[1]).toEqual([
      'https://a.com/',
      'https://c.com/',
    ])
    await saver.moveBack(first)
    const second = await saver.moveTabs(ab.id, [a], ab.id, {
      tabId: b,
      after: true,
    })
    expect(urls(await sessions.list())[0]).toEqual([
      'https://b.com/',
      'https://a.com/',
    ])
    await saver.moveBack(second)
    expect(await sessions.list()).toEqual(before)
  })

  it('merges a whole list, which goes, into a locked one, and back', async () => {
    const { sessions, saver, before } = await threeLists()
    const [ab, , d] = before
    const ids = ab.tabs.map((t) => t.id)
    const moved = await saver.moveTabs(ab.id, ids, d.id, null)
    expect(urls(await sessions.list())).toEqual([
      ['https://c.com/'],
      ['https://d.com/', 'https://a.com/', 'https://b.com/'],
    ])
    await saver.moveBack(moved)
    const after = await sessions.list()
    expect(after).toHaveLength(3)
    expect(after).toEqual(expect.arrayContaining(before))
  })

  it('changes nothing if the list is locked or the other one is gone', async () => {
    const { sessions, saver, before } = await threeLists()
    const [ab, c, d] = before
    await expect(
      saver.moveTabs(d.id, [d.tabs[0].id], c.id, null),
    ).rejects.toThrow('Unlock')
    await expect(
      saver.moveTabs(ab.id, [ab.tabs[0].id], 'gone', null),
    ).rejects.toThrow('no longer exists')
    expect(await sessions.list()).toEqual(before)
  })
})

describe('import', () => {
  it('adds lists from a OneTab export and reports what it added', async () => {
    const { sessions, saver } = setup()
    const result = await saver.import(
      'https://a.com | A\nhttps://b.com | B\n\nhttps://c.com | C',
    )
    expect(result).toEqual({ lists: 2, tabs: 3 })
    expect(await sessions.list()).toHaveLength(2)
  })

  it('turns parse problems into messages for the user', async () => {
    const { saver } = setup()
    await expect(saver.import('')).rejects.toThrow('The file is empty.')
  })
})

describe('saving unused suspended tabs', () => {
  it('saves them into one list and closes them', async () => {
    const { clock, browser, sessions, saver } = setup({
      saveSuspendedAfterDays: 7,
    })
    const day = 24 * 60
    browser.addTab({ active: true })
    browser.addTab({
      url: 'https://old.com/',
      placeholder: true,
      suspendedAt: clock.now(),
    })
    clock.advanceMinutes(8 * day)
    browser.addTab({
      url: 'https://new.com/',
      placeholder: true,
      suspendedAt: clock.now(),
    })
    expect(await saver.saveUnusedTabs()).toBe(1)
    const [list] = await sessions.list()
    expect(list.name).toBe('Not opened for 7 days')
    expect(list.tabs.map((t) => t.url)).toEqual(['https://old.com/'])
    expect(browser.tabs.map((t) => t.url)).not.toContain('https://old.com/')
  })
})

describe('tab groups', () => {
  it('saves a window with its groups and restores them as groups', async () => {
    const { browser, sessions, saver } = setup({ restoreWithoutLoading: false })
    browser.groups.set(5, { title: 'Work', color: 'blue', collapsed: false })
    browser.addTab({ active: true })
    browser.addTab({ url: 'https://a.com/', groupId: 5 })
    browser.addTab({ url: 'https://b.com/' })
    browser.addTab({ url: 'https://c.com/', groupId: 5 })
    await saver.saveWindow(1)
    const [list] = await sessions.list()
    expect(list.groups).toEqual([
      {
        id: expect.any(String),
        title: 'Work',
        color: 'blue',
        collapsed: false,
      },
    ])

    await saver.restoreSession(list.id, 1, false)
    const a = browser.byUrl('https://a.com/')
    expect(a.groupId).not.toBe(-1)
    expect(browser.byUrl('https://c.com/').groupId).toBe(a.groupId)
    expect(browser.byUrl('https://b.com/').groupId).toBe(-1)
    expect(browser.groups.get(a.groupId)).toMatchObject({ title: 'Work' })
  })

  it('saves one group into a list named after it', async () => {
    const { browser, sessions, saver } = setup()
    browser.groups.set(5, { title: 'Trip', color: 'red', collapsed: false })
    browser.addTab({ active: true })
    browser.addTab({ url: 'https://a.com/', groupId: 5 })
    browser.addTab({ url: 'https://b.com/' })
    expect(await saver.saveGroup(5, 1)).toBe(1)
    const [list] = await sessions.list()
    expect(list.name).toBe('Trip')
    expect(browser.tabs.map((t) => t.url)).toContain('https://b.com/')
    expect(browser.tabs.map((t) => t.url)).not.toContain('https://a.com/')
  })
})
