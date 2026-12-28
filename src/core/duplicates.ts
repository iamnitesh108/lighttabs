import type { TabInfo } from './tab.ts'
import { isSuspendableUrl } from './urls.ts'

/**
 * The same for every tab open on one web page, or null for a browser page.
 * A suspended tab counts as the page it stands for. The whole address
 * counts: the part after # can be a different page of a web app.
 */
function addressKey(tab: TabInfo): string | null {
  if (!isSuspendableUrl(tab.url)) return null
  // An incognito tab has its own logins, so it isn't a copy of a normal one.
  return `${tab.incognito} ${tab.url}`
}

/**
 * The tabs of each web page, by a key for the page, in the order given.
 * Tabs in different containers have different logins, so they aren't copies.
 * If the container of one isn't known, it could be a copy of any of them:
 * they are shown together, for the user to judge.
 */
export function tabsByPage(tabs: readonly TabInfo[]): Map<string, TabInfo[]> {
  const pages = new Map<string, TabInfo[]>()
  for (const [address, same] of groupBy(tabs, addressKey)) {
    if (same.some((t) => t.container === null)) {
      pages.set(address, same)
      continue
    }
    for (const [key, copies] of groupBy(
      same,
      (t) => `${address} ${t.container}`,
    ))
      pages.set(key, copies)
  }
  return pages
}

/**
 * The extra copies of web pages open more than once, so that closing them
 * leaves each page open.
 *
 * Tabs that would be missed are never picked, even if that leaves two
 * copies: ones whose container isn't known, pinned ones, ones playing
 * audio, and the tab in front of a window. Without any of those, the copy
 * used last stays.
 */
export function duplicateTabs(tabs: readonly TabInfo[]): TabInfo[] {
  return extraCopies(tabsByPage(tabs.filter((t) => t.container !== null)))
}

/** All but one of each page's copies, by the rules above. */
export function extraCopies(pages: ReadonlyMap<string, TabInfo[]>): TabInfo[] {
  return [...pages.values()].flatMap((copies) => {
    const closable = copies.filter((t) => !t.pinned && !t.audible && !t.active)
    if (closable.length < copies.length) return closable
    return closable.toSorted((a, b) => b.lastAccessed - a.lastAccessed).slice(1)
  })
}

function groupBy(
  tabs: readonly TabInfo[],
  keyOf: (tab: TabInfo) => string | null,
): Map<string, TabInfo[]> {
  const groups = new Map<string, TabInfo[]>()
  for (const tab of tabs) {
    const key = keyOf(tab)
    if (key !== null) groups.set(key, [...(groups.get(key) ?? []), tab])
  }
  return groups
}
