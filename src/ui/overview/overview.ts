import { plural } from '../../core/format.ts'
import type {
  Arrangement,
  OverviewItem,
  WindowOverview,
} from '../../core/overview.ts'
import {
  arrangementKey,
  isArranged,
  noArrangement,
  overviewOf,
  tabsOf,
} from '../../core/overview.ts'
import type { ContainerIds } from '../../core/containers.ts'
import { tabContainersKey, withContainers } from '../../core/containers.ts'
import {
  duplicateTabs,
  extraCopies,
  tabsByPage,
} from '../../core/duplicates.ts'
import { tabsBySite } from '../../core/by-site.ts'
import { columnOrder } from '../../core/grid-nav.ts'
import { placeholderPath } from '../../core/placeholder.ts'
import type { GroupInfo } from '../../core/sessions.ts'
import type { TabInfo } from '../../core/tab.ts'
import { isSuspended } from '../../core/tab.ts'
import { searchScore, searchWords } from '../../core/tab-search.ts'
import { hostOf, isSuspendableUrl } from '../../core/urls.ts'
import { isBrave } from '../../platform/brave.ts'
import { ChromeBrowser } from '../../platform/browser.ts'
import { SessionValue } from '../../platform/session-value.ts'
import { send } from '../../shared/messages.ts'
import { byId, el } from '../shared/dom.ts'
import { faviconUrl } from '../shared/favicon.ts'
import { groupColorValues } from '../shared/group-color.ts'
import { setUpToggle } from '../shared/toggle.ts'
import { highlighted } from './highlighted.ts'
import { setUpMenu } from './menu.ts'
import { SavedResults, savedKey } from './saved-results.ts'

// Everything here happens only while this page is open: it reads the tabs
// when it opens, and again only when a tab changes. Searching works on the
// tabs already read, so typing never waits for the browser.

const browser = new ChromeBrowser(chrome.runtime.getURL(placeholderPath))
const windowsElement = byId('windows')
const resultsElement = byId('results')
const emptyElement = byId('empty')
const search = byId<HTMLInputElement>('search')
const resetOrder = byId<HTMLButtonElement>('reset-order')
const oneColumn = byId<HTMLButtonElement>('one-column')
const reverse = byId<HTMLButtonElement>('reverse')
const groupBySite = byId<HTMLButtonElement>('group-by-site')
/** Read here; only the background writes it. */
const savedOrder = new SessionValue<Arrangement>(arrangementKey)

const containerIds = new SessionValue<ContainerIds>(tabContainersKey)

let tabs: TabInfo[] = []
let groups = new Map<number, GroupInfo>()
/** The tabs "Close duplicate tabs" would close. */
let duplicateIds = new Set<number>()
/** The tabs of each web page, to mark the pages open more than once. */
let pages = new Map<string, TabInfo[]>()
/** The page each tab is on, as a key of pages. */
let pageOf = new Map<number, string>()
/** All extra copies, also those that may be in another container. */
let extraCount = 0
/**
 * Set while only some tabs are shown: the copies of one page (a key of pages),
 * or of every page with duplicates.
 */
let only: { page: string } | 'duplicates' | null = null
/** Window ids in the order shown: the first is "Window 1". */
let windowIds: number[] = []
/** The page of the card under the pointer or the keyboard, if any. */
let pointedPage: string | undefined
/** Whether "Close duplicate tabs" in the menu is pointed at. */
let pointsAtClose = false
/** Where the page was scrolled to before showing one page's tabs. */
let scrollBefore = 0
/** The tabs matching the search, best first (or one page's tabs), and the one Enter opens. */
let results: TabInfo[] = []
let selected = 0
/** Saved tabs matching the search; selected goes on into them. */
const saved = new SavedResults(() => showSearch())
let ownTabId: number | undefined
/** Cards shown from last to first; what's saved is always first to last. */
let reversed = false
/** Tabs of all windows grouped by site. They can't be arranged by hand then. */
let bySite = false
const ownUrl = chrome.runtime.getURL('ui/overview/overview.html')

/** Reads the tabs again and redraws. */
async function refresh(): Promise<void> {
  // Every window can have an overview; they don't list each other.
  tabs = withContainers(
    (await browser.queryTabs()).filter(
      (t) => t.id !== ownTabId && !t.url.startsWith(ownUrl),
    ),
    isBrave() ? ((await containerIds.get()) ?? {}) : null,
  )
  duplicateIds = new Set(duplicateTabs(tabs).map((t) => t.id))
  pages = tabsByPage(tabs)
  pageOf = new Map(
    [...pages].flatMap(([key, copies]) =>
      copies.map((t) => [t.id, key] as const),
    ),
  )
  extraCount = extraCopies(pages).length
  groups = await groupsOf(tabs)
  const order = (await savedOrder.get()) ?? noArrangement
  const windows = overviewOf(tabs, order)
  windowIds = windows.map((w) => w.windowId)
  resetOrder.hidden = bySite || !isArranged(tabs, order)
  const suspended = tabs.filter(isSuspended).length
  const counts = [
    plural(tabs.length, 'tab'),
    windows.length > 1 && `${windows.length} windows`,
    suspended > 0 && `${suspended} suspended`,
  ]
  byId('summary').replaceChildren(
    counts.filter(Boolean).join(' · '),
    ...(extraCount > 0 ? [' · ', duplicatesButton()] : []),
  )

  // A redraw while the keyboard is on a card (a tab changed somewhere) would
  // otherwise send focus back to the top of the page.
  keepingFocus(() =>
    windowsElement.replaceChildren(
      ...(bySite ? [renderSites()] : windows.map(renderWindow)),
    ),
  )
  showSearch()
}

/** One grid per window: ungrouped tabs as cards, each group a whole row. */
function renderWindow(
  { windowId, items }: WindowOverview,
  index: number,
  { length }: readonly WindowOverview[],
): HTMLElement {
  return el(
    'section',
    { class: 'window' },
    length > 1 &&
      el(
        'h2',
        { class: 'window-title' },
        `Window ${index + 1} · ${plural(tabsOf(items).length, 'tab')}`,
      ),
    el(
      'div',
      { class: 'cards items' },
      ...ordered(items).map(renderItem),
      newTabCard(windowId),
    ),
  )
}

/** The same grid for all windows together: each site a row, then the rest. */
function renderSites(): HTMLElement {
  const { sites, others } = tabsBySite(tabs)
  return el(
    'div',
    { class: 'cards items' },
    ...ordered(sites).map((s) =>
      el(
        'div',
        { class: 'group site' },
        el(
          'h2',
          { class: 'site-title' },
          s.site,
          el('span', { class: 'muted' }, plural(s.tabs.length, 'tab')),
        ),
        el(
          'div',
          { class: 'cards' },
          ...ordered(s.tabs).map((tab) => renderCard(tab)),
        ),
      ),
    ),
    ...ordered(others).map((tab) => renderCard(tab)),
  )
}

/** Cards or groups in the order shown. */
function ordered<T>(items: readonly T[]): readonly T[] {
  return reversed ? items.toReversed() : items
}

/** Runs something that replaces or moves elements, keeping focus where it was. */
function keepingFocus(change: () => void): void {
  const selectors = focusedSelectors()
  change()
  for (const selector of selectors) {
    const found = document.querySelector<HTMLElement>(selector)
    if (!found) continue
    // A card's small buttons are hidden, so can't take focus, until the
    // focus is on the card.
    found.closest('.card')?.querySelector<HTMLElement>('.card-open')?.focus()
    found.focus()
    return
  }
}

/**
 * Finds the focused card, group title or new tab card again after a redraw,
 * best match first. Suspending gives a tab a new id: its card is then found
 * by its place and address.
 */
function focusedSelectors(): string[] {
  const focused = document.activeElement
  if (!(focused instanceof HTMLElement)) return []
  // A tab can have a card in both places, one of them hidden.
  const savedCard = focused.closest<HTMLElement>('[data-saved]')
  if (savedCard)
    return [`[data-saved="${CSS.escape(savedCard.dataset.saved!)}"] .card-open`]
  const place = [windowsElement, resultsElement].find((p) =>
    p.contains(focused),
  )
  if (!place) return []
  const card = focused.closest<HTMLElement>('.card')
  if (card) {
    const { tab, window: windowId, index, url = '' } = card.dataset
    const position = `[data-window="${windowId}"][data-index="${index}"]`
    return [
      `#${place.id} .card[data-tab="${tab}"] .${focused.className}`,
      `#${place.id} .card${position}[data-url="${CSS.escape(url)}"] .${focused.className}`,
    ]
  }
  const group = focused.closest<HTMLElement>('.group')
  if (group) return [`.group[data-key="${group.dataset.key}"] .group-title`]
  return [`.new-tab[data-window="${focused.dataset.window}"]`]
}

/**
 * Shows everything grouped, or only some tabs: while searching the matches,
 * best first, or the tabs open on one page. The selection stays on the same
 * tab, unless the search is a new one: then the best match is selected.
 */
function showSearch(isNew = false): void {
  const words = searchWords(search.value)
  const copies = copiesToShow()
  // Down to one tab of each page, there's nothing left to compare.
  if (copies.length === 0) only = null
  const searching = words.length > 0
  const filtered = searching || only !== null
  const previous = isNew ? undefined : resultKeys()[selected]
  results = searching
    ? tabs
        .map((tab) => ({ tab, score: searchScore(tab, words) }))
        .filter((r): r is { tab: TabInfo; score: number } => r.score !== null)
        .toSorted((a, b) => b.score - a.score) // stable: ties keep tab order
        .map((r) => r.tab)
    : copies.flat()
  keepingFocus(() => saved.search(words, new Set(results.map((t) => t.url))))
  selected =
    previous === undefined ? 0 : Math.max(0, resultKeys().indexOf(previous))

  byId('copies-bar').hidden = only === null
  byId('copies-text').textContent =
    `${results.length} tabs open on ${only === 'duplicates' ? plural(copies.length, 'page') : 'this page'}`
  windowsElement.hidden = filtered
  resultsElement.hidden = !filtered
  if (filtered) {
    keepingFocus(() =>
      resultsElement.replaceChildren(
        ...results.map((tab) =>
          // Without a search, the focus is on the cards themselves.
          renderCard(tab, words),
        ),
      ),
    )
    // Each page's copies start a row, so they can be told apart.
    const firsts = new Set(copies.map((c) => results.indexOf(c[0])))
    for (const i of firsts)
      resultsElement.children[i].classList.add('starts-row')
  }
  if (searching) markSelected()
  const empty = searching
    ? resultKeys().length === 0 && !saved.pending
    : tabs.length === 0
  emptyElement.hidden = !empty
  emptyElement.textContent = searching ? 'No tabs match.' : 'No other tabs.'
}

/** What tells the results apart: the open tabs, then the saved ones. */
function resultKeys(): (number | string)[] {
  return [...results.map((t) => t.id), ...saved.matches.map(savedKey)]
}

/** The tabs to show on their own, page by page; only pages with copies. */
function copiesToShow(): TabInfo[][] {
  if (only === null) return []
  const page = only === 'duplicates' ? null : only.page
  return [...tabsByPage(tabs)]
    .filter(([key, copies]) => copies.length > 1 && (!page || key === page))
    .map(([, copies]) => copies)
}

function renderItem(item: OverviewItem): HTMLElement {
  if (item.kind === 'tab') return movableCard(item.tab, item.key)
  const group = groups.get(item.groupId)
  return el(
    'div',
    {
      class: 'group',
      'data-key': item.key,
      style: group && `--group-color: ${groupColorValues[group.color]}`,
    },
    el(
      'h3',
      {
        class: 'group-title',
        // The whole group is moved by its title.
        draggable: 'true',
        tabindex: 0,
        title: 'Drag to move the group, or press Alt+Up or Alt+Down',
      },
      el('span', { class: 'dot' }),
      group?.title || 'Tab group',
      el('span', { class: 'muted' }, plural(item.tabs.length, 'tab')),
    ),
    el(
      'div',
      { class: 'cards' },
      ...ordered(item.tabs).map((tab) => movableCard(tab)),
    ),
  )
}

/** The last card of a window's grid: opens a new tab in that window. */
function newTabCard(windowId: number): HTMLElement {
  return el(
    'button',
    {
      class: 'new-tab',
      type: 'button',
      'data-window': windowId,
      title: 'Open a new tab in this window',
    },
    el('span', { class: 'new-tab-plus', 'aria-hidden': 'true' }, '+'),
    'New tab',
  )
}

/** A card that can be dragged (search results keep their best-first order). */
function movableCard(tab: TabInfo, key?: string): HTMLElement {
  const card = renderCard(tab)
  card.draggable = true
  if (key) card.dataset.key = key
  return card
}

/** A tab's card; the words searched are given for the ones shown as a result. */
function renderCard(tab: TabInfo, words?: readonly string[]): HTMLElement {
  const title = tab.title || tab.url
  const group = groups.get(tab.groupId)
  // Copies look the same: their windows tell them apart. With one page's
  // tabs shown, the site is the same on all of them.
  const inWindow =
    (only !== null || bySite) &&
    windowIds.length > 1 &&
    `Window ${windowIds.indexOf(tab.windowId) + 1}`
  const site =
    (!inWindow || bySite || only === 'duplicates') &&
    (hostOf(tab.url) || tab.url)
  const states = [tab.pinned && 'Pinned']
  const copies = copiesButton(tab)
  // Its button leaves less room: a long site is what can be cut off.
  const details = (
    copies ? [...states, inWindow, site] : [site, inWindow, ...states]
  )
    .filter(Boolean)
    .join(' · ')
  const classes = [
    'card',
    isSuspended(tab) && 'suspended',
    isHighlighted(tab) && 'highlighted',
  ]
  // A button can't hold another one: the one that opens the tab lies over
  // the whole card, and the small ones lie on top of it.
  return el(
    'div',
    {
      class: classes.filter(Boolean).join(' '),
      'data-tab': tab.id,
      'data-window': tab.windowId,
      'data-index': tab.index,
      'data-url': tab.url,
    },
    cardIcon(tab),
    el('button', {
      class: 'card-open',
      type: 'button',
      'aria-current': tab.active ? 'true' : undefined,
      title: tab.url,
      'aria-label': [title, group?.title, details, soundOf(tab)]
        .filter(Boolean)
        .join(', '),
    }),
    el(
      'div',
      { class: 'card-text' },
      el(
        'span',
        { class: 'card-title', 'aria-hidden': 'true' },
        ...highlighted(title, words ?? []),
      ),
      el(
        'div',
        { class: 'card-details' },
        el(
          'span',
          { class: 'card-host', 'aria-hidden': 'true' },
          // The group a result is in isn't visible otherwise.
          (words || bySite) &&
            group &&
            el(
              'span',
              {
                class: 'card-group',
                style: `--group-color: ${groupColorValues[group.color]}`,
              },
              el('span', { class: 'dot' }),
              group.title || 'Tab group',
            ),
          details,
        ),
        copies,
      ),
    ),
    soundButton(tab),
    el(
      'button',
      {
        class: 'close',
        type: 'button',
        'aria-label': `Close ${title}`,
        title: 'Close tab',
      },
      '×',
    ),
  )
}

/**
 * On a page open more than once, how many tabs it's open in. It shows only
 * those tabs, or all again.
 */
function copiesButton(tab: TabInfo): HTMLElement | null {
  const count = copyCount(pageOf.get(tab.id))
  if (count < 2) return null
  return el(
    'button',
    {
      class: 'copies',
      type: 'button',
      title: showsOnePage() ? 'Show all tabs' : 'Show only these tabs',
    },
    `${count} copies`,
  )
}

/** The part of the summary that counts the duplicates, to show them. */
function duplicatesButton(): HTMLElement {
  return el(
    'button',
    {
      class: 'show-duplicates',
      type: 'button',
      title: 'Show only the pages open more than once',
    },
    plural(extraCount, 'duplicate'),
  )
}

/** Whether only the copies of a single page are shown. */
function showsOnePage(): boolean {
  return only !== null && only !== 'duplicates'
}

/** How many tabs are open on a page. */
function copyCount(page: string | undefined): number {
  return page === undefined ? 0 : (pages.get(page)?.length ?? 0)
}

/**
 * Whether a card stands out now: all copies of the page pointed at, or the
 * tabs "Close duplicate tabs" would close while that is pointed at.
 */
function isHighlighted(tab: TabInfo): boolean {
  if (pointsAtClose) return duplicateIds.has(tab.id)
  // With only one page's tabs shown, all of them would.
  if (showsOnePage() || pointedPage === undefined) return false
  return pageOf.get(tab.id) === pointedPage && copyCount(pointedPage) > 1
}

/** Highlights what belongs to the element under the pointer or the keyboard. */
function pointAt(target: Element | null): void {
  const card = target?.closest<HTMLElement>('.card')
  const page = pageOf.get(Number(card?.dataset.tab))
  const atClose = !!target?.closest('#close-duplicates')
  // Moving within a card changes nothing.
  if (page === pointedPage && atClose === pointsAtClose) return
  pointedPage = page
  pointsAtClose = atClose
  const ids = new Set(tabs.filter(isHighlighted).map((t) => t.id))
  for (const element of document.querySelectorAll<HTMLElement>('.card'))
    element.classList.toggle(
      'highlighted',
      ids.has(Number(element.dataset.tab)),
    )
}

/** Shows only the tabs open on the same page as a card's, that one selected. */
function showCopies(card: HTMLElement): void {
  const tab = tabs.find((t) => t.id === Number(card.dataset.tab))
  const page = tab && pageOf.get(tab.id)
  if (tab && page !== undefined) showOnly({ page }, tab)
}

/** Shows only some copies, with the focus on one of them (or the first). */
function showOnly(copies: NonNullable<typeof only>, focused?: TabInfo): void {
  if (only === null) scrollBefore = window.scrollY
  only = copies
  search.value = ''
  showSearch()
  window.scrollTo(0, 0)
  const card = focused ? `.card[data-tab="${focused.id}"]` : '.card'
  resultsElement.querySelector<HTMLElement>(`${card} .card-open`)?.focus()
}

function showAll(): void {
  only = null
  showSearch()
  window.scrollTo(0, scrollBefore)
  search.focus({ preventScroll: true })
}

/**
 * The site's icon is also the button that suspends the tab, or loads it if
 * it's suspended. Browser pages can't be suspended: theirs is only an icon.
 */
function cardIcon(tab: TabInfo): HTMLElement {
  const icon = el('img', {
    class: 'favicon',
    src: faviconUrl(tab.url, 32),
    alt: '',
    draggable: 'false', // drag the card, not its icon
    width: 24,
    height: 24,
    loading: 'lazy',
    decoding: 'async',
  })
  const suspended = isSuspended(tab)
  if (!suspended && !isSuspendableUrl(tab.url))
    return el('span', { class: 'card-icon' }, icon)
  return el(
    'button',
    {
      class: 'suspend-toggle',
      type: 'button',
      'aria-pressed': String(suspended),
      'aria-label': `Suspend ${tab.title || tab.url}`,
      title: suspended ? 'Suspended. Click to unsuspend' : 'Suspend tab',
    },
    icon,
  )
}

/** What a tab's speaker says, if it has one. */
function soundOf(tab: TabInfo): 'Playing' | 'Muted' | null {
  if (tab.muted) return 'Muted'
  return tab.audible ? 'Playing' : null
}

/** The speaker on a tab that plays sound or is muted, to mute or unmute it. */
function soundButton(tab: TabInfo): HTMLElement | null {
  const sound = soundOf(tab)
  if (!sound) return null
  const { content } = byId<HTMLTemplateElement>('sound-button')
  const button = content.firstElementChild!.cloneNode(true) as HTMLElement
  button.setAttribute('aria-pressed', String(tab.muted))
  button.setAttribute('aria-label', `Mute ${tab.title || tab.url}`)
  button.title = `${sound}. Click to ${tab.muted ? 'unmute' : 'mute'}`
  return button
}

function select(index: number): void {
  const count = resultKeys().length
  if (count === 0) return
  selected = (index + count) % count
  markSelected()?.scrollIntoView({ block: 'nearest' })
}

/** Outlines the card Enter opens, and returns it. */
function markSelected(): Element | undefined {
  const cards = document.querySelectorAll('#results .card, #saved-cards .card')
  for (const [i, card] of cards.entries())
    card.classList.toggle('selected', i === selected)
  return cards[selected]
}

/** Opens a saved tab and switches to it. Like on the saved page, it leaves its list. */
async function openSaved(key: string | undefined): Promise<void> {
  const match = saved.matches.find((m) => savedKey(m) === key)
  const windowId = (await chrome.windows.getCurrent()).id
  if (!match || windowId === undefined) return
  try {
    await send('restore-tab', {
      sessionId: match.list.id,
      tabId: match.tab.id,
      windowId,
      active: true,
    })
  } catch (error) {
    say((error as Error).message)
  }
}

async function groupsOf(
  list: readonly TabInfo[],
): Promise<Map<number, GroupInfo>> {
  const ids = [...new Set(list.map((t) => t.groupId))].filter((id) => id >= 0)
  const found = new Map<number, GroupInfo>()
  for (const id of ids) {
    const group = await browser.getGroup(id)
    if (group) found.set(id, group)
  }
  return found
}

/**
 * Switches to a tab, like clicking it in the tab bar. A tab gets a new id
 * when it's suspended; if that happened since the page was drawn, the tabs
 * are read again and the tab at the same place in its window is opened.
 */
async function openTab(
  tabId: number,
  windowId: number,
  index: number,
): Promise<void> {
  try {
    await browser.activate(tabId)
  } catch {
    await refresh()
    const moved = tabs.find((t) => t.windowId === windowId && t.index === index)
    if (!moved) return
    await browser.activate(moved.id)
  }
  await browser.focusWindow(windowId)
}

/**
 * Asks the background to do something with a card's tab. If the tab got a
 * new id (it was suspended), it's done to the tab at the same place with
 * the same address, and to nothing if there's none: never a different tab.
 */
async function sendForCard(
  type:
    'close-tab' | 'suspend-tab' | 'unsuspend-tab' | 'mute-tab' | 'unmute-tab',
  card: HTMLElement,
): Promise<void> {
  const { tab, window: windowId, index, url } = card.dataset
  try {
    await send(type, { tabId: Number(tab) })
  } catch {
    await refresh()
    const moved = tabs.find(
      (t) =>
        t.windowId === Number(windowId) &&
        t.index === Number(index) &&
        t.url === url,
    )
    if (moved) await send(type, { tabId: moved.id })
  }
}

/**
 * Closes a tab, like its × in the tab bar. The card goes at once; the page
 * redraws when the browser reports the tab closed.
 */
async function closeTab(card: HTMLElement): Promise<void> {
  card.remove()
  tabs = tabs.filter((t) => t.id !== Number(card.dataset.tab))
  showSearch() // keeps the search results and their selection in step
  await sendForCard('close-tab', card)
}

/**
 * Suspends a card's tab, or loads it if it's suspended. The button changes
 * when the browser reports the tab changed, so it always tells the truth.
 */
async function toggleSuspended(
  card: HTMLElement,
  button: Element,
): Promise<void> {
  const suspended = button.getAttribute('aria-pressed') === 'true'
  try {
    await sendForCard(suspended ? 'unsuspend-tab' : 'suspend-tab', card)
  } catch (error) {
    say((error as Error).message)
  }
}

/** Mutes a card's tab, or unmutes it; like above, the button changes later. */
async function toggleMuted(card: HTMLElement, button: Element): Promise<void> {
  const muted = button.getAttribute('aria-pressed') === 'true'
  await sendForCard(muted ? 'unmute-tab' : 'mute-tab', card)
}

/** Shows a line of text in place of the summary, until the next redraw. */
function say(text: string): void {
  byId('summary').textContent = text
}

document.addEventListener('click', (event) => {
  const target = event.target as Element
  if (target.closest('.show-duplicates')) {
    showOnly('duplicates')
    return
  }
  const newTab = target.closest<HTMLElement>('.new-tab')
  if (newTab) {
    void send('open-new-tab', { windowId: Number(newTab.dataset.window) })
    return
  }
  const card = target.closest<HTMLElement>('.card')
  if (!card) return
  if (card.dataset.saved !== undefined) {
    void openSaved(card.dataset.saved)
    return
  }
  const toggle = target.closest('.suspend-toggle')
  const sound = target.closest('.sound')
  if (toggle) void toggleSuspended(card, toggle)
  else if (sound) void toggleMuted(card, sound)
  else if (target.closest('.close')) void closeTab(card)
  else if (target.closest('.copies')) {
    if (showsOnePage()) showAll()
    else showCopies(card)
  } else if (target.closest('.card-open, .card-icon'))
    void openTab(
      Number(card.dataset.tab),
      Number(card.dataset.window),
      Number(card.dataset.index),
    )
})

document.addEventListener('mouseover', (event) =>
  pointAt(event.target as Element),
)
document.addEventListener('focusin', (event) =>
  pointAt(event.target as Element),
)
document.documentElement.addEventListener('mouseleave', () => pointAt(null))

// Arranging by hand, like icons on a phone's home screen: the dragged one
// takes the place of whatever the pointer moves onto, and the rest move
// out of the way at once, so what you see is where it lands. Everything
// moves among its siblings only: an ungrouped card or a whole group (by its
// title) within its window's grid, a group's card within its group. The
// tab bar itself doesn't change.

let dragged: HTMLElement | null = null
/**
 * What the last move was made over. Moving shifts the grid under a still
 * pointer (a group is a whole row); acting on the same thing again would
 * move it back and forth.
 */
let movedOver: Element | null = null

/** What is moved from this point: a group by its title, else a card. */
function movableAt(target: Element): HTMLElement | null {
  return (
    target.closest('.group-title')?.closest<HTMLElement>('.group') ??
    target.closest<HTMLElement>('.card')
  )
}

/** The child of container that holds target, if any. */
function childHolding(container: Element, target: Element): HTMLElement | null {
  let node: Element | null = target
  while (node && node.parentElement !== container) node = node.parentElement
  return node as HTMLElement | null
}

/** Puts moved where other is now; other and the ones between shift by one. */
function takePlace(moved: HTMLElement, other: Element): void {
  const after =
    moved.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING
  if (after) other.after(moved)
  else other.before(moved)
}

/** Tab cards and groups can be moved; the new tab card can't. */
const isMovable = (e: Element): boolean => e.matches('.card, .group')

const isCard = (e: Element | null): e is HTMLElement =>
  e?.classList.contains('card') ?? false

/**
 * The card right above or below one, in the same column. Only within its
 * run of cards: a group row in between ends the column.
 */
function cardInColumn(card: HTMLElement, step: -1 | 1): HTMLElement | null {
  const { left, top } = card.getBoundingClientRect()
  const next = (e: Element) =>
    step < 0 ? e.previousElementSibling : e.nextElementSibling
  for (let e = next(card); isCard(e); e = next(e)) {
    const box = e.getBoundingClientRect()
    if (Math.abs(box.left - left) < 2 && box.top !== top) return e
  }
  return null
}

/**
 * Saves the new order of the moved one and its siblings. The page already
 * shows it; it's redrawn once the change is stored, like in other windows.
 */
async function saveOrder(moved: HTMLElement): Promise<void> {
  const container = moved.parentElement
  if (!container) return
  const siblings = ordered(
    [...container.children].filter(isMovable) as HTMLElement[],
  )
  if (container.classList.contains('items'))
    await send('arrange-items', {
      keys: siblings.map((e) => e.dataset.key ?? ''),
    })
  else
    await send('arrange-cards', {
      tabIds: siblings.map((c) => Number(c.dataset.tab)),
    })
}

windowsElement.addEventListener('dragstart', (event) => {
  dragged = movableAt(event.target as Element)
  movedOver = null
  if (!dragged || !event.dataTransfer) return
  event.dataTransfer.effectAllowed = 'move'
  dragged.classList.add('dragging')
})

// Listened on the whole page: moving a card can shrink the grid from under
// the pointer, and a drop there must keep what's shown, not undo it.
document.addEventListener('dragover', (event) => {
  if (!dragged) return
  event.preventDefault() // allows the drop anywhere on the page
  const container = dragged.parentElement
  const target = event.target as Element
  if (!container?.contains(target)) return
  const over = childHolding(container, target)
  // The new tab card stays last: nothing is dropped after it.
  if (!over || over === movedOver || !isMovable(over)) return
  movedOver = over
  if (over !== dragged) takePlace(dragged, over)
})

document.addEventListener('drop', (event) => {
  if (dragged) event.preventDefault()
})

// Saved when the drag ends, not on drop: the drop event doesn't always
// arrive, but the drag always ends, saying whether the drop was accepted.
windowsElement.addEventListener('dragend', (event) => {
  const moved = dragged
  dragged = null
  moved?.classList.remove('dragging')
  if (!moved) return
  // Cancelled with Escape, or dropped outside the page: put it back.
  if (event.dataTransfer?.dropEffect === 'none') void refresh()
  else void saveOrder(moved)
})

// The same with the keyboard: Alt+Left or Alt+Right moves a card one place,
// Alt+Up or Alt+Down one row (into the place of the card above or below);
// Alt+Up or Alt+Down on a group's title moves the group.
windowsElement.addEventListener('keydown', (event) => {
  const up = event.key === 'ArrowUp' || event.key === 'ArrowLeft'
  const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown'
  if (
    !event.altKey ||
    (!vertical && event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')
  )
    return
  if (bySite) return
  const moved = movableAt(event.target as Element)
  const group = moved?.classList.contains('group')
  if (!moved || (group && !vertical)) return
  event.preventDefault() // Alt+Left would otherwise go back in history
  const other =
    !group && vertical
      ? cardInColumn(moved, up ? -1 : 1)
      : up
        ? moved.previousElementSibling
        : moved.nextElementSibling
  if (!other || !isMovable(other)) return
  // Moving an element drops its focus.
  keepingFocus(() => takePlace(moved, other))
  void saveOrder(moved)
})

// Moving between cards without the mouse: Left and Right go through them in
// reading order, Up and Down down each column and on to the next one (see
// columnWalk), and Enter opens it (each stop is a button). From anywhere else on the page, an arrow key goes to
// the first card. While searching, the arrows move through the results.
const focusStops = '.card-open, .group-title, .new-tab'

document.addEventListener('keydown', (event) => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
  const sideways = event.key === 'ArrowLeft' || event.key === 'ArrowRight'
  const vertical = event.key === 'ArrowUp' || event.key === 'ArrowDown'
  if ((!sideways && !vertical) || (windowsElement.hidden && !only)) return
  event.preventDefault() // the arrows would scroll the page
  const place = only ? resultsElement : windowsElement
  const stops = [...place.querySelectorAll<HTMLElement>(focusStops)]
  const target = event.target as Element
  // From a card's small buttons, move as if from the card.
  const from = place.contains(target)
    ? (target.closest('.card')?.querySelector<HTMLElement>('.card-open') ??
      target.closest<HTMLElement>(focusStops))
    : null
  if (!from) {
    stops[0]?.focus()
    return
  }
  const back = event.key === 'ArrowLeft' || event.key === 'ArrowUp'
  if (sideways) {
    stops[stops.indexOf(from) + (back ? -1 : 1)]?.focus()
    return
  }
  const walk = columnWalk()
  walk[walk.indexOf(from) + (back ? -1 : 1)]?.focus()
})

/**
 * Every card in the order Up and Down go through them. Each run of cards
 * between groups is a grid of its own, gone through column by column; a
 * group is its title, then its cards the same way.
 */
function columnWalk(): HTMLElement[] {
  const walk: HTMLElement[] = []
  const addGrid = (stops: HTMLElement[]) => {
    // Measured by the whole card: its button sits inside the border, a pixel
    // off from the new tab card in the same column.
    const boxes = stops.map((s) =>
      (s.closest('.card') ?? s).getBoundingClientRect(),
    )
    const order = columnOrder(boxes)
    walk.push(...order.map((i) => stops[i]))
  }
  if (only) {
    addGrid([...resultsElement.querySelectorAll<HTMLElement>('.card-open')])
    return walk
  }
  for (const grid of windowsElement.querySelectorAll('.items')) {
    let run: HTMLElement[] = []
    for (const child of grid.children) {
      if (child.classList.contains('group')) {
        addGrid(run)
        run = []
        walk.push(...child.querySelectorAll<HTMLElement>('.group-title'))
        addGrid([...child.querySelectorAll<HTMLElement>('.card-open')])
      } else {
        const stop = child.matches(focusStops)
          ? (child as HTMLElement)
          : child.querySelector<HTMLElement>(focusStops)
        if (stop) run.push(stop)
      }
    }
    addGrid(run)
  }
  return walk
}

setUpToggle(oneColumn, 'overview', (on) =>
  document.body.classList.toggle('one-column', on),
)
setUpToggle(reverse, 'overview', (on) => (reversed = on))
setUpToggle(groupBySite, 'overview', (on) => (bySite = on))
for (const button of [reverse, groupBySite])
  button.addEventListener('click', () => void refresh())

setUpMenu(say, () => ({
  closable: duplicateIds.size,
  unsure: extraCount - duplicateIds.size,
}))

// The saved page takes this page's place in the tab, and its button comes
// back here. Replacing keeps the switches out of the tab's history.
byId('show-saved').addEventListener('click', () =>
  location.replace('../saved/saved.html'),
)

resetOrder.addEventListener('click', async () => {
  await send('reset-arrangement', {})
  await refresh()
})

byId('show-all').addEventListener('click', showAll)

byId('more-saved').addEventListener('click', () =>
  location.replace(
    `../saved/saved.html?search=${encodeURIComponent(search.value)}`,
  ),
)

search.addEventListener('input', () => {
  only = null
  showSearch(true)
})

search.addEventListener('keydown', (event) => {
  // The arrows go to the cards then, like in the whole overview.
  if (only) return
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault() // keep the cursor in place
    select(selected + (event.key === 'ArrowDown' ? 1 : -1))
  } else if (event.key === 'Enter') {
    const tab = results[selected]
    if (tab) void openTab(tab.id, tab.windowId, tab.index)
    else void openSaved(resultKeys()[selected]?.toString())
  } else if (event.key === 'Escape' && search.value) {
    event.preventDefault()
    search.value = ''
    showSearch()
  }
})

// Escape goes back from only some copies to all tabs, wherever the focus is.
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && only) showAll()
})

// Typing anywhere on the page goes into the search box.
document.addEventListener('keydown', (event) => {
  const typing =
    event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey
  if (typing && document.activeElement !== search) search.focus()
})

// Coming back to this tab: up to date, and ready to type a new search.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  void refresh()
  search.focus()
  search.select()
})

// Tabs change in bursts (a window of tabs suspending at once): wait for a
// quiet moment, then read them once.
let timer: ReturnType<typeof setTimeout> | undefined
function scheduleRefresh(): void {
  clearTimeout(timer)
  // Nobody sees a hidden page: it's redrawn once, when it's shown again.
  if (document.hidden) return
  // Redrawing would drop the card being dragged: wait until it's let go.
  timer = setTimeout(() => (dragged ? scheduleRefresh() : void refresh()), 150)
}

for (const event of [
  chrome.tabs.onCreated,
  chrome.tabs.onRemoved,
  chrome.tabs.onMoved,
  chrome.tabs.onAttached,
  chrome.tabs.onDetached,
  chrome.tabs.onReplaced,
  chrome.tabGroups.onUpdated,
] as chrome.events.Event<() => void>[]) {
  event.addListener(scheduleRefresh)
}
// Coming back to this tab already redraws the page.
chrome.tabs.onActivated.addListener(({ tabId }) => {
  if (tabId !== ownTabId) scheduleRefresh()
})
// Cards arranged here or in another window's overview: show the same order.
chrome.storage.session.onChanged.addListener((changes) => {
  if (arrangementKey in changes || tabContainersKey in changes)
    scheduleRefresh()
})
chrome.tabs.onUpdated.addListener((_id, change) => {
  // Only what the cards show; loading progress and the like are ignored.
  if (
    change.title ||
    change.url ||
    change.discarded !== undefined ||
    change.audible !== undefined ||
    change.mutedInfo ||
    change.pinned !== undefined ||
    change.groupId !== undefined
  )
    scheduleRefresh()
})

ownTabId = (await chrome.tabs.getCurrent())?.id
await refresh()
search.focus()
