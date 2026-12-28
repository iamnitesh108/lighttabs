import type { TabInfo } from './tab.ts'
import { isSuspendableUrl } from './urls.ts'

/**
 * The extra copies of web pages open more than once, so that closing them
 * leaves each page open. A suspended tab counts as the page it stands for.
 * Only the whole address makes a duplicate: the part after # can be a
 * different page of a web app.
 *
 * Tabs that would be missed are never picked, even if that leaves two
 * copies: pinned ones, ones playing audio, and the tab in front of a window.
 * Without any of those, the copy used last stays.
 */
export function duplicateTabs(tabs: readonly TabInfo[]): TabInfo[] {
  const copies = new Map<string, TabInfo[]>()
  for (const tab of tabs) {
    if (!isSuspendableUrl(tab.url)) continue
    // An incognito tab has its own logins, so it isn't a copy of a normal one.
    const key = `${tab.incognito} ${tab.url}`
    copies.set(key, [...(copies.get(key) ?? []), tab])
  }
  return [...copies.values()].flatMap((same) => {
    const closable = same.filter((t) => !t.pinned && !t.audible && !t.active)
    if (closable.length < same.length) return closable
    return closable.toSorted((a, b) => b.lastAccessed - a.lastAccessed).slice(1)
  })
}
