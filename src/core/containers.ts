import type { TabInfo } from './tab.ts'

/**
 * Brave's containers keep the logins of their tabs apart, but the browser
 * doesn't tell an extension which container a tab is in. It does give this
 * extension's own pages separate storage in each one, so the suspended-tab
 * page can keep a random id there: the same for all tabs of a container,
 * and different between containers.
 */
export type ContainerIds = Record<string, string>

/** Where the id of each tab is kept in storage.session, by tab id. */
export const tabContainersKey = 'tab-containers'

/**
 * The tabs with the container each one is in: null while it isn't known,
 * which is until the tab is suspended for the first time. Pass null for
 * a browser without containers.
 */
export function withContainers(
  tabs: readonly TabInfo[],
  ids: ContainerIds | null,
): TabInfo[] {
  return tabs.map((t) => ({
    ...t,
    container: ids === null ? '' : (ids[t.id] ?? null),
  }))
}
