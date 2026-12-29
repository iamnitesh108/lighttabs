import { formatSavedAt } from '../../core/format.ts'
import type { SavedMatch } from '../../core/saved-search.ts'
import { searchSavedTabs } from '../../core/saved-search.ts'
import type { SavedSession } from '../../core/sessions.ts'
import { hostOf } from '../../core/urls.ts'
import { SessionStore } from '../../platform/session-store.ts'
import { byId, el } from '../shared/dom.ts'
import { OtherResults } from '../shared/other-results.ts'
import { tabLink } from '../shared/tab-link.ts'

/** More than this is quicker to look through on the saved page. */
const mostShown = 24

/**
 * The saved tabs matching the search, below the open ones. The lists are
 * read when a search starts, and let go when it ends.
 */
export class SavedResults {
  /** The matches shown, best first. */
  matches: SavedMatch[] = []

  private readonly store = new SessionStore()
  private readonly others: OtherResults
  private readonly rows = byId('saved-rows')
  private readonly more = byId('more-saved')
  private lists: SavedSession[] | null = null
  private reading = false
  private readonly searchAgain: () => void

  /** searchAgain is called when the lists were read or turned on or off. */
  constructor(searchAgain: () => void) {
    this.searchAgain = searchAgain
    this.others = new OtherResults(searchAgain)
    this.store.onChange(() => {
      if (this.lists || this.reading) void this.read()
    })
  }

  /** Whether it isn't known yet if there are matches. */
  get pending(): boolean {
    return this.reading && !this.lists
  }

  /** Shows the matches, but for pages already found open. No words: nothing. */
  search(words: readonly string[], open: ReadonlySet<string>): void {
    const searching = words.length > 0
    if (!searching || !this.others.on) this.lists = null
    else if (!this.lists && !this.reading) void this.read()
    const all = this.lists ? searchSavedTabs(this.lists, words, open) : []
    this.matches = all.slice(0, mostShown)
    this.others.show(all.length)
    this.more.hidden = all.length <= mostShown
    const now = Date.now()
    this.rows.replaceChildren(
      ...this.matches.map((match) => renderMatch(match, words, now)),
    )
  }

  private async read(): Promise<void> {
    this.reading = true
    try {
      this.lists = await this.store.list()
    } finally {
      this.reading = false
    }
    this.searchAgain()
  }
}

/** What tells a saved tab's row from all others. */
export function savedKey({ list, tab }: SavedMatch): string {
  return `${list.id} ${tab.id}`
}

function renderMatch(
  match: SavedMatch,
  words: readonly string[],
  now: number,
): HTMLElement {
  const { list, tab } = match
  const listName = list.name || formatSavedAt(list.createdAt, now)
  return el(
    'li',
    { class: 'tab', 'data-saved': savedKey(match) },
    tabLink(tab, words),
    el(
      'span',
      { class: 'tab-host' },
      [hostOf(tab.url), listName].filter(Boolean).join(' · '),
    ),
  )
}
