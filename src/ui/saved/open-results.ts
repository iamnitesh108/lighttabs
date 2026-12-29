import { placeholderPath } from '../../core/placeholder.ts'
import type { TabInfo } from '../../core/tab.ts'
import { isSuspended } from '../../core/tab.ts'
import { bestMatches, searchWords } from '../../core/tab-search.ts'
import { hostOf } from '../../core/urls.ts'
import { ChromeBrowser } from '../../platform/browser.ts'
import { byId, el } from '../shared/dom.ts'
import { faviconUrl } from '../shared/favicon.ts'
import { highlighted } from '../shared/highlighted.ts'
import { OtherResults } from '../shared/other-results.ts'

/** More would push the lists out of view; the overview shows them all. */
const mostShown = 12

/** The open tabs matching the search, above the lists. A click switches to one. */
export class OpenResults {
  private readonly browser = new ChromeBrowser(
    chrome.runtime.getURL(placeholderPath),
  )
  private readonly cards = byId('open-cards')
  private readonly more = byId('more-open')
  private readonly others: OtherResults
  private query = ''

  constructor() {
    this.others = new OtherResults(() => void this.search(this.query))
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.search(this.query)
    })
    this.cards.addEventListener('click', (event) => {
      const card = (event.target as Element).closest<HTMLElement>('.card')
      if (card)
        void this.open(Number(card.dataset.tab), Number(card.dataset.window))
    })
  }

  /** The tabs are read for each search and on coming back to the page: they're not watched in between. */
  async search(query: string): Promise<void> {
    this.query = query
    const words = searchWords(query)
    const searching = words.length > 0
    const tabs =
      searching && this.others.on ? await this.browser.queryTabs() : []
    if (query !== this.query) return // a newer search is on its way
    const own = chrome.runtime.getURL('')
    const found = bestMatches(
      tabs.filter((t) => !t.url.startsWith(own)),
      words,
    )
    this.others.show(found.length)
    this.more.hidden = found.length <= mostShown
    this.cards.replaceChildren(
      ...found.slice(0, mostShown).map((tab) => renderCard(tab, words)),
    )
  }

  private async open(tabId: number, windowId: number): Promise<void> {
    try {
      await this.browser.activate(tabId)
      await this.browser.focusWindow(windowId)
    } catch {
      // Closed since, or its id changed when it was suspended.
      await this.search(this.query)
    }
  }
}

function renderCard(tab: TabInfo, words: readonly string[]): HTMLElement {
  const title = tab.title || tab.url
  const site = hostOf(tab.url) || tab.url
  return el(
    'div',
    {
      class: isSuspended(tab) ? 'card suspended' : 'card',
      'data-tab': tab.id,
      'data-window': tab.windowId,
    },
    el(
      'span',
      { class: 'card-icon' },
      el('img', {
        class: 'favicon',
        src: faviconUrl(tab.url, 32),
        alt: '',
        width: 24,
        height: 24,
      }),
    ),
    el('button', {
      class: 'card-open',
      type: 'button',
      title: tab.url,
      'aria-label': `Switch to ${title}, ${site}`,
    }),
    el(
      'div',
      { class: 'card-text', 'aria-hidden': 'true' },
      el('span', { class: 'card-title' }, ...highlighted(title, words)),
      el(
        'div',
        { class: 'card-details' },
        el('span', { class: 'card-host' }, site),
      ),
    ),
  )
}
