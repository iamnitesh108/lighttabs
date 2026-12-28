import { tabsBySite } from '../../core/by-site.ts'
import { formatSavedAt, plural } from '../../core/format.ts'
import type { SavedSession, SavedTab } from '../../core/sessions.ts'
import { hostOf } from '../../core/urls.ts'
import { el } from '../shared/dom.ts'

export type ListedTab = { list: SavedSession; tab: SavedTab }
/** Part of the page, with the tabs of its rows, in order. */
export type Section = { section: HTMLElement; tabs: ListedTab[] }

type RenderRow = (listed: ListedTab, details: string) => HTMLElement

/** The saved tabs of all lists by site, each site drawn like a list. */
export class SiteSections {
  private readonly renderRow: RenderRow
  /** What was drawn last, by all it shows, to redraw only what changes. */
  private drawn = new Map<string, HTMLElement>()

  constructor(renderRow: RenderRow) {
    this.renderRow = renderRow
  }

  /** The lists come newest first; so do the copies of a page then. */
  render(lists: readonly SavedSession[], now: number): Section[] {
    const { sites, others } = tabsBySite(
      lists.flatMap((list) =>
        list.tabs.map((tab) => ({ url: tab.url, list, tab })),
      ),
    )
    const names = new Map(
      lists.map((l) => [l.id, l.name || formatSavedAt(l.createdAt, now)]),
    )
    const nameOf = ({ list }: ListedTab) => names.get(list.id)!
    const before = this.drawn
    this.drawn = new Map()
    const section = (
      title: string,
      tabs: ListedTab[],
      details: (listed: ListedTab) => string,
    ): Section => {
      const shown = tabs.map((t) => [
        t.list.id,
        t.list.locked,
        t.tab.id,
        nameOf(t),
      ])
      const key = JSON.stringify([title, shown])
      const drawn =
        before.get(key) ??
        renderSection(
          title,
          tabs.map((t) => this.renderRow(t, details(t))),
        )
      this.drawn.set(key, drawn)
      return { section: drawn, tabs }
    }
    const sections = sites.map((s) => section(s.site, s.tabs, nameOf))
    if (others.length > 0)
      sections.push(
        section('Other sites', others, (t) =>
          [hostOf(t.tab.url), nameOf(t)].filter(Boolean).join(' · '),
        ),
      )
    return sections
  }
}

function renderSection(title: string, rows: HTMLElement[]): HTMLElement {
  return el(
    'section',
    { class: 'list', 'aria-label': title },
    el(
      'div',
      { class: 'list-header' },
      el(
        'div',
        {},
        el('h2', { class: 'list-name' }, title),
        el('p', { class: 'muted' }, plural(rows.length, 'tab')),
      ),
    ),
    el('ul', { class: 'tabs' }, ...rows),
  )
}
