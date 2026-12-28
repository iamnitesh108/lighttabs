import { siteOf } from './sites.ts'

export type TabsBySite<T> = {
  /** Sites with several tabs, by name. */
  sites: { site: string; tabs: T[] }[]
  /** Tabs that are the only one of their site, then browser pages. */
  others: T[]
}

/**
 * Groups tabs, open or saved, by site. Within a site they're in the order
 * of their addresses, so similar ones are next to each other.
 */
export function tabsBySite<T extends { url: string }>(
  tabs: readonly T[],
): TabsBySite<T> {
  const found = new Map<string, T[]>()
  const withoutSite: T[] = []
  for (const tab of tabs.toSorted((a, b) => compare(a.url, b.url))) {
    const site = siteOf(tab.url)
    const same = site === null ? withoutSite : found.get(site)
    if (same) same.push(tab)
    else if (site !== null) found.set(site, [tab])
  }
  const bySite = [...found]
    .map(([site, siteTabs]) => ({ site, tabs: siteTabs }))
    .toSorted((a, b) => compare(a.site, b.site))
  return {
    sites: bySite.filter((s) => s.tabs.length > 1),
    others: [
      ...bySite.filter((s) => s.tabs.length === 1).flatMap((s) => s.tabs),
      ...withoutSite,
    ],
  }
}

function compare(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}
