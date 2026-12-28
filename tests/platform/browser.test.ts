import { afterEach, describe, expect, it, vi } from 'vitest'
import { ChromeBrowser } from '../../src/platform/browser.ts'
import { testPlaceholderBase } from '../support/fakes.ts'

/** Records the calls that change a tab, in order. */
function stubTabs(tab: { discarded: boolean } | null): string[] {
  const calls: string[] = []
  vi.stubGlobal('chrome', {
    tabs: {
      get: async () => {
        if (!tab) throw new Error('No tab with id: 1.')
        return tab
      },
      reload: async () => void calls.push('reload'),
      update: async (_id: number, { url }: { url: string }) =>
        void calls.push(url),
    },
  })
  return calls
}

describe('ChromeBrowser.navigate', () => {
  const url = 'https://example.com/'
  const browser = new ChromeBrowser(testPlaceholderBase)

  afterEach(() => vi.unstubAllGlobals())

  it('loads an unloaded tab first, so it stays in its container', async () => {
    const calls = stubTabs({ discarded: true })
    expect(await browser.navigate(1, url)).toBe(true)
    expect(calls).toEqual(['reload', url])
  })

  it('opens the address right away in a loaded tab', async () => {
    const calls = stubTabs({ discarded: false })
    expect(await browser.navigate(1, url)).toBe(true)
    expect(calls).toEqual([url])
  })

  it('says when the tab is gone', async () => {
    stubTabs(null)
    expect(await browser.navigate(1, url)).toBe(false)
  })
})

describe('ChromeBrowser and sound', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('tells whether a tab is muted, and mutes it', async () => {
    const tab = {
      id: 1,
      url: 'https://a.com/',
      audible: true,
      mutedInfo: { muted: false },
    }
    vi.stubGlobal('chrome', {
      tabs: {
        get: async () => tab,
        update: async (_id: number, { muted }: { muted: boolean }) => {
          tab.mutedInfo.muted = muted
        },
      },
    })
    const browser = new ChromeBrowser(testPlaceholderBase)
    expect(await browser.getTab(1)).toMatchObject({
      audible: true,
      muted: false,
    })
    await browser.setMuted(1, true)
    expect(await browser.getTab(1)).toMatchObject({
      audible: true,
      muted: true,
    })
  })
})

/** Like the browser, discarding gives the tab a new id and unmutes it. */
function stubDiscard(muted: boolean): unknown[] {
  const updates: unknown[] = []
  vi.stubGlobal('chrome', {
    tabs: {
      get: async () => ({ mutedInfo: { muted } }),
      discard: async () => ({ id: 2, discarded: true }),
      update: async (...update: unknown[]) => void updates.push(update),
    },
  })
  return updates
}

describe('ChromeBrowser.discard', () => {
  afterEach(() => vi.unstubAllGlobals())

  const browser = new ChromeBrowser(testPlaceholderBase)

  it('keeps a muted tab muted', async () => {
    const updates = stubDiscard(true)
    expect(await browser.discard(1)).toBe(true)
    expect(updates).toEqual([[2, { muted: true }]])
  })

  it('leaves other tabs alone', async () => {
    const updates = stubDiscard(false)
    expect(await browser.discard(1)).toBe(true)
    expect(updates).toEqual([])
  })
})
