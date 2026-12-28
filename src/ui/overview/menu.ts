import { plural } from '../../core/format.ts'
import { send } from '../../shared/messages.ts'
import { describeStatus } from '../shared/copy.ts'
import { byId } from '../shared/dom.ts'

// The overview's menu: actions for whole windows, the settings, and the
// options of the tab the overview was opened from. It's a popover, so the
// browser closes it on Escape or a click outside. Its details are read each
// time it opens; nothing runs while it's closed.

const menu = byId('menu')
const menuButton = byId('menu-button')
const openedFromSection = byId('opened-from')
const toggleSite = byId<HTMLInputElement>('toggle-site')
const togglePause = byId<HTMLInputElement>('toggle-pause')

/** The tab the overview was opened from. */
let openedFrom: { tabId: number; groupId: number } | null = null

/**
 * Connects the menu; say shows a line of text on the page, and
 * countDuplicates tells how many tabs "Close duplicates" would close, and
 * how many more it leaves because they may be in another container.
 */
export function setUpMenu(
  say: (text: string) => void,
  countDuplicates: () => { closable: number; unsure: number },
): void {
  /** Runs something, showing its error if it fails. */
  const run = async (action: () => Promise<unknown>): Promise<void> => {
    try {
      await action()
    } catch (error) {
      say(error instanceof Error ? error.message : String(error))
    }
  }

  menu.addEventListener('beforetoggle', (event) => {
    if (event.newState !== 'open') return
    placeUnderButton()
    showDuplicates(countDuplicates())
    void run(fill)
  })

  menu.addEventListener('click', (event) => {
    const item = (event.target as Element).closest<HTMLElement>('[data-action]')
    if (!item) return
    menu.hidePopover()
    void run(async () => {
      const result = await actions[item.dataset.action as MenuAction]()
      if (result) say(result)
    })
  })

  toggleSite.addEventListener('change', () => run(() => toggle('toggle-site')))
  togglePause.addEventListener('change', () =>
    run(() => toggle('toggle-pause')),
  )

  // The page's own keys (arrows between cards, typing to search) don't
  // apply inside the menu; the arrows go through its items instead.
  menu.addEventListener('keydown', (event) => {
    event.stopPropagation()
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    event.preventDefault()
    const items = [
      ...menu.querySelectorAll<HTMLElement>('button, input:enabled'),
    ].filter((item) => item.checkVisibility())
    const at = items.indexOf(document.activeElement as HTMLElement)
    const step = event.key === 'ArrowDown' ? 1 : -1
    items[(at + step + items.length) % items.length]?.focus()
  })

  // Next time the page is shown, it may be from another tab.
  document.addEventListener('visibilitychange', () => menu.hidePopover())
}

/** What each item does; a returned text is shown on the page. */
const actions = {
  'suspend-others': async () => {
    const { count } = await send('suspend-others', await ownWindow())
    return count === 0
      ? 'No tabs to suspend in this window.'
      : `Suspending ${plural(count, 'tab')}.`
  },
  'unsuspend-all': async () => {
    const { count } = await send('unsuspend-all', await ownWindow())
    return count === 0
      ? 'No suspended tabs in this window.'
      : `Loading ${plural(count, 'tab')}, a few at a time.`
  },
  'save-window': async () => {
    await send('save-window', await ownWindow())
  },
  'save-all-windows': async () => {
    await send('save-all-windows', await ownWindow())
  },
  'close-duplicates': async () => {
    const { count } = await send('close-duplicates', {})
    // Otherwise the cards disappearing show it.
    if (count === 0) return 'No duplicate tabs to close.'
  },
  settings: () => chrome.runtime.openOptionsPage(),
  'save-tab': async () => {
    if (openedFrom) await send('save-tab', { tabId: openedFrom.tabId })
  },
  'suspend-group': async () => {
    if (!openedFrom) return
    const { count } = await send('suspend-group', {
      groupId: openedFrom.groupId,
    })
    return count === 0
      ? 'No tabs to suspend in this group.'
      : `Suspending ${plural(count, 'tab')}.`
  },
  'save-group': async () => {
    if (!openedFrom) return
    await send('save-group', {
      groupId: openedFrom.groupId,
      ...(await ownWindow()),
    })
  },
} satisfies Record<string, () => Promise<string | void>>

type MenuAction = keyof typeof actions

/** The window this page is in; asked each time, as tabs can be moved. */
async function ownWindow(): Promise<{ windowId: number }> {
  const { id } = await chrome.windows.getCurrent()
  if (id === undefined) throw new Error('This window is closing.')
  return { windowId: id }
}

/** Popovers are placed on the whole page, not next to their button. */
function placeUnderButton(): void {
  const { bottom, right } = menuButton.getBoundingClientRect()
  menu.style.top = `${bottom + 4}px`
  menu.style.right = `${document.documentElement.clientWidth - right}px`
}

/** Offers to close duplicate tabs, and says why some stay; nothing if there are none. */
function showDuplicates(count: { closable: number; unsure: number }): void {
  byId('close-duplicates').hidden = count.closable === 0
  byId('close-duplicates-label').textContent =
    `Close ${plural(count.closable, 'duplicate tab')}`
  byId('unsure-duplicates').hidden = count.unsure === 0
  byId('unsure-duplicates').textContent =
    `${plural(count.unsure, 'duplicate')} may be in another container. LightTabs can tell once the copies have been suspended.`
}

async function fill(): Promise<void> {
  openedFromSection.hidden = true
  await showShortcuts()
  openedFrom = await send('opened-from', await ownWindow())
  if (!openedFrom) return
  await showOpenedFrom(openedFrom)
  openedFromSection.hidden = false
}

async function showOpenedFrom(tab: {
  tabId: number
  groupId: number
}): Promise<void> {
  const status = await send('tab-status', { tabId: tab.tabId })
  byId('opened-from-title').textContent = status.title
  byId('opened-from-status').textContent = describeStatus(status)
  byId('opened-from-group').hidden =
    tab.groupId === chrome.tabGroups.TAB_GROUP_ID_NONE

  toggleSite.checked = status.excludedBy !== null
  toggleSite.disabled = status.site === null
  byId('toggle-site-label').textContent = status.site
    ? `Never suspend ${status.excludedBy ?? status.site}`
    : 'Never suspend this site'
  togglePause.checked = status.paused
  togglePause.disabled = status.site === null
}

/** Changes an option of the tab and shows the result; the menu stays open. */
async function toggle(option: 'toggle-site' | 'toggle-pause'): Promise<void> {
  if (!openedFrom) return
  await send(option, { tabId: openedFrom.tabId })
  await showOpenedFrom(openedFrom)
}

/** Shows the keyboard shortcuts the user actually has (they can change them). */
async function showShortcuts(): Promise<void> {
  const commands = await chrome.commands.getAll()
  for (const kbd of menu.querySelectorAll<HTMLElement>('kbd')) {
    kbd.textContent =
      commands.find((c) => c.name === kbd.dataset.command)?.shortcut ?? ''
  }
}
