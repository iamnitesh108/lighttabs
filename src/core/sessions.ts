/** The browser's tab group colours. */
export const groupColors = [
  'grey',
  'blue',
  'red',
  'yellow',
  'green',
  'pink',
  'purple',
  'cyan',
  'orange',
] as const
export type GroupColor = (typeof groupColors)[number]

/** A tab group as the user sees it. */
export type GroupInfo = { title: string; color: GroupColor; collapsed: boolean }

export type SavedGroup = GroupInfo & { id: string }

/** A tab kept in a saved list. */
export type SavedTab = {
  id: string
  url: string
  title: string
  /** The saved group it was in, if any. */
  group?: string
}

/** A group of tabs saved together (for example one window). */
export type SavedSession = {
  id: string
  /** Empty until the user names it; the UI then shows the date. */
  name: string
  createdAt: number
  /** A locked list stays when its tabs are restored, and can't be deleted by accident. */
  locked: boolean
  tabs: SavedTab[]
  /** Tab groups in the list (missing in lists saved by older versions). */
  groups?: SavedGroup[]
}

/**
 * A tab about to be saved. Tabs with the same group key were in the same
 * group (the key is the browser's group id, or a saved group's id).
 */
export type TabToSave = {
  url: string
  title: string
  group?: GroupInfo & { key: number | string }
}

export function newSession(
  tabs: readonly TabToSave[],
  options: {
    now: number
    makeId: () => string
    skipDuplicates: boolean
    name?: string
  },
): SavedSession {
  const seen = new Set<string>()
  const saved: SavedTab[] = []
  const groups = new Map<number | string, SavedGroup>()
  for (const tab of tabs) {
    if (options.skipDuplicates) {
      if (seen.has(tab.url)) continue
      seen.add(tab.url)
    }
    let group: SavedGroup | undefined
    if (tab.group) {
      const { key, title, color, collapsed } = tab.group
      group = groups.get(key)
      if (!group) {
        group = { id: options.makeId(), title, color, collapsed }
        groups.set(key, group)
      }
    }
    saved.push({
      id: options.makeId(),
      url: tab.url,
      title: tab.title.trim() || tab.url,
      ...(group && { group: group.id }),
    })
  }
  return {
    id: options.makeId(),
    name: options.name ?? '',
    createdAt: options.now,
    locked: false,
    tabs: saved,
    ...(groups.size > 0 && { groups: [...groups.values()] }),
  }
}

/** The list without some tabs; a group left with no tabs goes too. */
export function withoutTabs(
  session: SavedSession,
  tabIds: ReadonlySet<string>,
): SavedSession {
  const tabs = session.tabs.filter((t) => !tabIds.has(t.id))
  if (!session.groups) return { ...session, tabs }
  const used = new Set(tabs.map((t) => t.group))
  return {
    ...session,
    tabs,
    groups: session.groups.filter((g) => used.has(g.id)),
  }
}

/** Tabs taken out of a list, with the list as it was, to put them back. */
export type RemovedTabs = { list: SavedSession; tabIds: string[] }

/**
 * The list with removed tabs back in their places. What changed since then
 * stays changed: other tabs removed or added, a new name.
 */
export function withTabsBack(
  session: SavedSession,
  { list, tabIds }: RemovedTabs,
): SavedSession {
  const present = new Set([...session.tabs.map((t) => t.id), ...tabIds])
  const before = new Set(list.tabs.map((t) => t.id))
  return withTabsAndGroups(
    session,
    [
      ...list.tabs.filter((t) => present.has(t.id)),
      ...session.tabs.filter((t) => !before.has(t.id)),
    ],
    [...(list.groups ?? []), ...(session.groups ?? [])],
  )
}

/** Tabs moved from one list to another, with what it takes to undo it. */
export type MovedTabs = {
  removed: RemovedTabs[]
  to: string
  /** The ids they have in the list they're in now. */
  addedIds: string[]
}

/** Where moved tabs go: beside a tab of the list, or null for its end. */
export type Place = { tabId: string; after: boolean } | null

/**
 * The list with copies of another list's tabs. They get new ids. A tab group
 * comes along if all its tabs do.
 */
export function withTabsFrom(
  session: SavedSession,
  source: SavedSession,
  tabIds: ReadonlySet<string>,
  place: Place,
  makeId: () => string,
): { session: SavedSession; addedIds: string[] } {
  const staying = new Set(
    source.tabs.filter((t) => !tabIds.has(t.id)).map((t) => t.group),
  )
  const groups = (source.groups ?? [])
    .filter((g) => !staying.has(g.id))
    .map((g) => ({ from: g.id, group: { ...g, id: makeId() } }))
  const added = source.tabs
    .filter((t) => tabIds.has(t.id))
    .map(({ url, title, group: from }): SavedTab => {
      const group = groups.find((g) => g.from === from)?.group.id
      return { id: makeId(), url, title, ...(group && { group }) }
    })
  return {
    session: withTabsAndGroups(
      session,
      withTabsAt(session.tabs, added, place),
      [...(session.groups ?? []), ...groups.map((g) => g.group)],
    ),
    addedIds: added.map((t) => t.id),
  }
}

/** The list with some of its tabs moved to another place in it. */
export function withTabsReordered(
  session: SavedSession,
  tabIds: ReadonlySet<string>,
  place: Place,
): SavedSession {
  const moved = session.tabs.filter((t) => tabIds.has(t.id))
  const others = session.tabs.filter((t) => !tabIds.has(t.id))
  return withTabsAndGroups(
    session,
    withTabsAt(others, moved, place),
    session.groups ?? [],
  )
}

/**
 * Puts tabs in their place among others, keeping each group's tabs together:
 * between two tabs of a group they join it, and away from the rest of their
 * own group they leave it.
 */
function withTabsAt(
  others: readonly SavedTab[],
  moved: readonly SavedTab[],
  place: Place,
): SavedTab[] {
  const beside = others.findIndex((t) => t.id === place?.tabId)
  const at = beside < 0 ? others.length : beside + (place?.after ? 1 : 0)
  const before = others[at - 1]?.group
  const after = others[at]?.group
  const placed = moved.map(({ group: own, ...tab }): SavedTab => {
    const staysInOwn =
      own === before || own === after || !others.some((t) => t.group === own)
    const group = before && before === after ? before : staysInOwn && own
    return { ...tab, ...(group && { group }) }
  })
  return [...others.slice(0, at), ...placed, ...others.slice(at)]
}

/** The list with these tabs, and those of the groups that have any. */
function withTabsAndGroups(
  session: SavedSession,
  tabs: SavedTab[],
  groups: readonly SavedGroup[],
): SavedSession {
  const used = new Set(tabs.map((t) => t.group))
  const byId = new Map(groups.map((g) => [g.id, g]))
  const kept = [...byId.values()].filter((g) => used.has(g.id))
  return {
    ...session,
    tabs,
    ...((session.groups || kept.length > 0) && { groups: kept }),
  }
}

/** The tabs of a list, with the saved group each one belongs to. */
export function tabsWithGroups(
  session: SavedSession,
): { tab: SavedTab; group: SavedGroup | undefined }[] {
  const byId = new Map(session.groups?.map((g) => [g.id, g]))
  return session.tabs.map((tab) => ({
    tab,
    group: tab.group === undefined ? undefined : byId.get(tab.group),
  }))
}

/** Newest first, the way people look for "the tabs I saved earlier". */
export function sortSessions(
  sessions: readonly SavedSession[],
): SavedSession[] {
  return sessions.toSorted((a, b) => b.createdAt - a.createdAt)
}

export function countTabs(sessions: readonly SavedSession[]): number {
  return sessions.reduce((sum, s) => sum + s.tabs.length, 0)
}

/**
 * Keeps only the tabs whose title or address contains every word of the
 * query, and only the sessions that still have tabs (or whose name matches).
 */
export function searchSessions(
  sessions: readonly SavedSession[],
  query: string,
): SavedSession[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return [...sessions]

  const matches = (text: string) => words.every((w) => text.includes(w))
  const result: SavedSession[] = []
  for (const session of sessions) {
    if (matches(session.name.toLowerCase())) {
      result.push(session)
      continue
    }
    const tabs = session.tabs.filter((t) =>
      matches(`${t.title} ${t.url}`.toLowerCase()),
    )
    if (tabs.length > 0) result.push({ ...session, tabs })
  }
  return result
}
