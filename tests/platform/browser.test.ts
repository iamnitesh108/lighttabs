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
