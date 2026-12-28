import { formatSavedAt } from '../../core/format.ts'
import type { SavedMatch } from '../../core/saved-search.ts'
import { searchSavedTabs } from '../../core/saved-search.ts'
import type { SavedSession } from '../../core/sessions.ts'
import { hostOf } from '../../core/urls.ts'
import { SessionStore } from '../../platform/session-store.ts'
import { byId, el } from '../shared/dom.ts'
import { faviconUrl } from '../shared/favicon.ts'
import { highlighted } from './highlighted.ts'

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
  private readonly section = byId('saved-results')
  private readonly cards = byId('saved-cards')
  private readonly more = byId('more-saved')
  private lists: SavedSession[] | null = null
  private reading = false
  private readonly onRead: () => void

  /** onRead is called when the lists were read, to search again. */
  constructor(onRead: () => void) {
    this.onRead = onRead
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
    if (words.length === 0) this.lists = null
    else if (!this.lists && !this.reading) void this.read()
    const all = this.lists ? searchSavedTabs(this.lists, words, open) : []
    this.matches = all.slice(0, mostShown)
    this.section.hidden = all.length === 0
    this.more.hidden = all.length <= mostShown
    const now = Date.now()
    this.cards.replaceChildren(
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
    this.onRead()
  }
}

/** What tells a saved tab's card from all others. */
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
  const details = [hostOf(tab.url) || tab.url, listName].join(' · ')
  return el(
    'div',
    { class: 'card', 'data-saved': savedKey(match) },
    el(
      'span',
      { class: 'card-icon' },
      el('img', {
        class: 'favicon',
        src: faviconUrl(tab.url, 32),
        alt: '',
        width: 24,
        height: 24,
        loading: 'lazy',
        decoding: 'async',
      }),
    ),
    el('button', {
      class: 'card-open',
      type: 'button',
      title: tab.url,
      'aria-label': `${tab.title}, ${details}, saved`,
    }),
    el(
      'div',
      { class: 'card-text' },
      el(
        'span',
        { class: 'card-title', 'aria-hidden': 'true' },
        ...highlighted(tab.title, words),
      ),
      el(
        'div',
        { class: 'card-details' },
        el('span', { class: 'card-host', 'aria-hidden': 'true' }, details),
      ),
    ),
  )
}
