import { plural } from '../../core/format.ts'
import { savedMoreThanOnce } from '../../core/saved-duplicates.ts'
import type { SavedSession } from '../../core/sessions.ts'
import { hostOf } from '../../core/urls.ts'
import { byId, el } from '../shared/dom.ts'
import type { ListedTab, Section } from './site-sections.ts'

/** A saved tab and its row on the page. */
type Copy = ListedTab & { row: HTMLElement }

/**
 * Marks the pages saved more than once, in the lists as they are. Nothing is
 * looked for until the user asks. Clicking a tab's "3 copies" highlights them
 * all, to go through them or remove some.
 */
export class DuplicateFinder {
  private readonly toggleButton = byId('find-duplicates')
  private readonly bar = byId('duplicates-bar')
  private readonly text = byId('duplicates-text')
  private readonly steps = byId('duplicates-steps')
  private readonly keepButton = byId('keep-one')

  private readonly redraw: () => void
  private readonly remove: (tabs: readonly Copy[]) => void
  private on = false
  private pages = 0
  /** The tabs shown that are saved more than once, from top to bottom. */
  private copies: Copy[] = []
  /** The page whose copies are highlighted, and the copy scrolled to last. */
  private url: string | undefined
  private at = 0

  constructor(actions: {
    redraw: () => void
    remove: (tabs: readonly Copy[]) => void
  }) {
    this.redraw = actions.redraw
    this.remove = actions.remove
    this.toggleButton.addEventListener('click', () => this.toggle(!this.on))
    byId('duplicates-done').addEventListener('click', () => this.toggle(false))
    byId('previous-copy').addEventListener('click', () => this.step(-1))
    byId('next-copy').addEventListener('click', () => this.step(1))
    this.keepButton.addEventListener('click', () =>
      this.remove(this.removable()),
    )
    document.addEventListener('keydown', (event) => this.onKey(event))
  }

  /** Marks the lists again after they were drawn. Does nothing while off. */
  update(sessions: readonly SavedSession[], shown: readonly Section[]): void {
    this.clear()
    if (!this.on) return
    const counts = savedMoreThanOnce(sessions)
    this.pages = counts.size
    for (const { section, tabs } of shown) {
      const rows = section.querySelectorAll<HTMLElement>('.tab')
      for (const [i, { list, tab }] of tabs.entries()) {
        const count = counts.get(tab.url)
        if (count)
          this.copies.push(this.label({ list, tab, row: rows[i] }, count))
      }
    }
    this.highlight(
      this.url && counts.has(this.url) ? this.url : undefined,
      this.at,
    )
  }

  private toggle(on: boolean): void {
    this.on = on
    this.url = undefined
    this.toggleButton.setAttribute('aria-pressed', String(on))
    this.bar.hidden = !on
    this.redraw()
  }

  private clear(): void {
    for (const { row } of this.copies) {
      row.querySelector('.copies')?.remove()
      row.classList.remove('copy')
    }
    this.copies = []
  }

  private label(copy: Copy, count: number): Copy {
    const button = el(
      'button',
      { class: 'copies', type: 'button', title: 'Highlight all its copies' },
      `${count} copies`,
    )
    button.addEventListener('click', () => {
      const { url } = copy.tab
      if (url === this.url) this.highlight(undefined)
      else {
        const same = this.copies.filter((c) => c.tab.url === url)
        this.highlight(url, same.indexOf(copy))
      }
    })
    copy.row.querySelector('.tab-host')!.before(button)
    return copy
  }

  /** Highlights every copy of a page, all in the same way. */
  private highlight(url: string | undefined, at = 0): void {
    this.url = url
    for (const { row, tab } of this.copies)
      row.classList.toggle('copy', tab.url === url)
    const same = this.highlighted()
    this.at = Math.max(0, Math.min(at, same.length - 1)) // some may be gone
    this.steps.hidden = same.length < 2
    this.keepButton.hidden = this.removable().length === 0
    this.keepButton.textContent = same.some((c) => c.list.locked)
      ? 'Keep only the locked'
      : 'Keep only the newest'
    this.describe(same.length)
  }

  private describe(copies: number): void {
    if (this.url)
      this.text.textContent = `Copy ${this.at + 1} of ${copies} · ${hostOf(this.url) || this.url}`
    else if (this.pages === 0)
      this.text.textContent = 'No page is saved more than once.'
    else
      this.text.textContent = `${plural(this.pages, 'page')} saved more than once. Click “copies” on a tab to highlight them.`
  }

  /** The copies of the page chosen. Ones hidden by a search aren't included. */
  private highlighted(): Copy[] {
    return this.copies.filter((c) => c.tab.url === this.url)
  }

  /** The copies that can go: none from locked lists, and one always stays. */
  private removable(): Copy[] {
    const same = this.highlighted()
    const unlocked = same.filter((c) => !c.list.locked)
    // The newest copy is the first one, in the lists and by site.
    return unlocked.length < same.length ? unlocked : unlocked.slice(1)
  }

  /** Scrolls to the next copy, or the previous one. */
  private step(by: 1 | -1): void {
    const same = this.highlighted()
    this.at = (this.at + by + same.length) % same.length
    this.describe(same.length)
    same[this.at].row.scrollIntoView({ block: 'center' })
  }

  private onKey(event: KeyboardEvent): void {
    // These keys have their own use while typing or in a dialog.
    if (!this.on || (event.target as Element).closest('input, dialog')) return
    if (event.key === 'Escape') {
      if (this.url) this.highlight(undefined)
      else this.toggle(false)
    } else if (
      this.url &&
      (event.key === 'ArrowDown' || event.key === 'ArrowUp')
    ) {
      event.preventDefault()
      this.step(event.key === 'ArrowDown' ? 1 : -1)
    }
  }
}
