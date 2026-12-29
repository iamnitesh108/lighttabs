import { el } from './dom.ts'
import { faviconUrl } from './favicon.ts'
import { highlighted } from './highlighted.ts'

/** The icon and title of a saved tab's row, as a link to its page. */
export function tabLink(
  tab: { url: string; title: string },
  words: readonly string[] = [],
): HTMLElement {
  return el(
    'a',
    { class: 'tab-link', href: tab.url, 'data-action': 'open', title: tab.url },
    el('img', {
      class: 'favicon',
      src: faviconUrl(tab.url),
      alt: '',
      loading: 'lazy',
      width: 16,
      height: 16,
    }),
    el('span', { class: 'tab-title' }, ...highlighted(tab.title, words)),
  )
}

/** Whether a click on a link asks for a new tab or window, as the browser does it. */
export function opensElsewhere(event: MouseEvent): boolean {
  return event.ctrlKey || event.metaKey || event.shiftKey || event.button !== 0
}
