import type { SavedSession, SavedTab } from './sessions.ts'
import { searchScore } from './tab-search.ts'

export type SavedMatch = { list: SavedSession; tab: SavedTab }

/**
 * The saved tabs matching a search, best first, then newest first. A page
 * saved more than once is there once, from its newest list; the addresses to
 * skip are those already found among the open tabs.
 */
export function searchSavedTabs(
  sessions: readonly SavedSession[],
  words: readonly string[],
  skip: ReadonlySet<string>,
): SavedMatch[] {
  const seen = new Set(skip)
  const matches: (SavedMatch & { score: number })[] = []
  for (const list of sessions.toSorted((a, b) => b.createdAt - a.createdAt)) {
    for (const tab of list.tabs) {
      if (seen.has(tab.url)) continue
      const score = searchScore(tab, words)
      if (score === null) continue
      seen.add(tab.url)
      matches.push({ list, tab, score })
    }
  }
  return matches.toSorted((a, b) => b.score - a.score)
}
