import type { TabInfo } from './tab.ts'
import { isSuspendableUrl } from './urls.ts'

/**
 * The same for every tab open on one web page, or null for a browser page.
 * A suspended tab counts as the page it stands for. The whole address
 * counts: the part after # can be a different page of a web app.
 */
export function pageKey(tab: TabInfo): string | null {
  if (!isSuspendableUrl(tab.url)) return null
  // An incognito tab has its own logins, so it isn't a copy of a normal one.
  return `${tab.incognito} ${tab.url}`
}

/** The tabs of each web page, by its key, in the order given. */
export function tabsByPage(tabs: readonly TabInfo[]): Map<string, TabInfo[]> {
  const pages = new Map<string, TabInfo[]>()
  for (const tab of tabs) {
    const key = pageKey(tab)
    if (key !== null) pages.set(key, [...(pages.get(key) ?? []), tab])
  }
  return pages
}

/**
 * The extra copies of web pages open more than once, so that closing them
 * leaves each page open.
 *
 * Tabs that would be missed are never picked, even if that leaves two
 * copies: pinned ones, ones playing audio, and the tab in front of a window.
 * Without any of those, the copy used last stays.
 */
export function duplicateTabs(tabs: readonly TabInfo[]): TabInfo[] {
  return [...tabsByPage(tabs).values()].flatMap((copies) => {
    const closable = copies.filter((t) => !t.pinned && !t.audible && !t.active)
    if (closable.length < copies.length) return closable
    return closable.toSorted((a, b) => b.lastAccessed - a.lastAccessed).slice(1)
  })
}
