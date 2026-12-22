import type { TabInfo } from '../core/tab.ts'
import type { Browser } from '../platform/browser.ts'
import type { Pages } from './pages.ts'
import type { ValueStore } from './ports.ts'
import type { Target } from './tab-actions.ts'

/**
 * The toolbar icon and the overview shortcut work like a switch: used on any tab it shows the
 * window's overview, used on the overview it goes back to the tab it came
 * from. Each window has its own overview, so each remembers its own tab.
 */
export class OverviewToggle {
  private readonly browser: Browser
  private readonly pages: Pages
  /** Per window, the tab its overview was last opened from (kept while the worker sleeps). */
  private readonly cameFrom: ValueStore<Record<string, Target>>

  constructor(
    browser: Browser,
    pages: Pages,
    cameFrom: ValueStore<Record<string, Target>>,
  ) {
    this.browser = browser
    this.pages = pages
    this.cameFrom = cameFrom
  }

  async toggle(from: Target): Promise<void> {
    const tab = await this.browser.getTab(from.tabId)
    if (!tab?.url.startsWith(this.pages.overviewUrl)) {
      // The saved page is the overview tab's other view, not a tab to go back to.
      if (!tab || !this.pages.isSavedPage(tab.url))
        await this.cameFrom.update((all) => ({ ...all, [from.windowId]: from }))
      await this.pages.showOverview(from.windowId)
      return
    }
    const back = await this.openedFrom(from.windowId)
    // The tab may have closed since; then the overview simply stays.
    if (!back) return
    await this.browser.activate(back.id)
    await this.browser.focusWindow(back.windowId)
  }

  /** The tab a window's overview was opened from, if it's still open. */
  async openedFrom(windowId: number): Promise<TabInfo | null> {
    const from = (await this.cameFrom.get())?.[windowId]
    return from ? this.browser.getTab(from.tabId) : null
  }

  /** The browser gave a tab a new id (it was suspended): still go back to it. */
  async tabReplaced(added: number, removed: number): Promise<void> {
    const all = Object.entries((await this.cameFrom.get()) ?? {})
    if (!all.some(([, from]) => from.tabId === removed)) return
    await this.cameFrom.update((current) =>
      Object.fromEntries(
        Object.entries(current ?? {}).map(([windowId, from]) => [
          windowId,
          from.tabId === removed ? { ...from, tabId: added } : from,
        ]),
      ),
    )
  }
}
