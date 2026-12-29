import { byId } from './dom.ts'

const key = 'search-everywhere'

/**
 * The part of a search with the other page's tabs: saved ones in the
 * overview, open ones on the saved page. The button beside the search box
 * turns it on or off, for both pages at once.
 */
export class OtherResults {
  private readonly section = byId('other-results')
  private readonly button = byId('search-everywhere')
  private readonly search = byId<HTMLInputElement>('search')
  /** What the box says when it searches this page only. */
  private readonly ownPlaceholder = this.search.placeholder

  /** onToggle is called to search again. */
  constructor(onToggle: () => void) {
    this.showState()
    this.button.addEventListener('click', () => {
      localStorage.setItem(key, this.on ? 'off' : 'on')
      this.showState()
      onToggle()
    })
    // Changed on a page in another tab.
    window.addEventListener('storage', (event) => {
      if (event.key !== key) return
      this.showState()
      onToggle()
    })
  }

  get on(): boolean {
    return localStorage.getItem(key) !== 'off'
  }

  show(found: number): void {
    this.section.hidden = found === 0
  }

  private showState(): void {
    this.button.setAttribute('aria-pressed', String(this.on))
    this.search.placeholder = this.on
      ? 'Search open and saved tabs'
      : this.ownPlaceholder
  }
}
