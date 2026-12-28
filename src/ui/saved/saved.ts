import { formatSavedAt, plural, startOfDay } from '../../core/format.ts'
import type {
  Place,
  SavedGroup,
  SavedSession,
  SavedTab,
} from '../../core/sessions.ts'
import {
  countTabs,
  searchSessions,
  sortSessions,
  tabsWithGroups,
} from '../../core/sessions.ts'
import { hostOf } from '../../core/urls.ts'
import { exportBackup, exportText } from '../../core/transfer.ts'
import { SessionStore } from '../../platform/session-store.ts'
import { send } from '../../shared/messages.ts'
import { byId, el } from '../shared/dom.ts'
import { faviconUrl } from '../shared/favicon.ts'
import { groupColorValues } from '../shared/group-color.ts'
import { setUpToggle } from '../shared/toggle.ts'
import { DuplicateFinder } from './duplicate-finder.ts'
import { askMergeTarget, setUpTabDrag } from './move-tabs.ts'
import type { ListedTab, Section } from './site-sections.ts'
import { SiteSections } from './site-sections.ts'

const store = new SessionStore()
const listsElement = byId('lists')
const message = byId('message')
const search = byId<HTMLInputElement>('search')

let sessions: SavedSession[] = []
/** What the Undo button does. */
let undoLast: () => Promise<unknown> = async () => {}
let windowId: number = chrome.windows.WINDOW_ID_CURRENT
/** While a list is being renamed, live updates wait, so the input isn't replaced. */
let editing = false
/** Tabs of all lists grouped by site, in place of the lists. */
let bySite = false
/** The day the lists were drawn, as their names say "Today" and "Yesterday". */
let drawnOn = 0

/** What each list was last drawn as, to redraw only the lists that change. */
let drawn = new WeakMap<SavedSession, HTMLElement>()

const siteSections = new SiteSections(({ list, tab }, details) => {
  const row = renderTab(list, tab, details)
  row.dataset.session = list.id // its section isn't a list
  return row
})

const duplicates = new DuplicateFinder({
  redraw: render,
  remove: (tabs) => void removeTabs(tabs),
})

async function load(): Promise<void> {
  sessions = sortSessions(await store.list())
  if (!editing) render()
}

/** Reads the changed lists again; the others stay the same objects. */
async function reload(ids: ReadonlySet<string>): Promise<void> {
  const changed = await Promise.all([...ids].map((id) => store.get(id)))
  sessions = sortSessions([
    ...sessions.filter((s) => !ids.has(s.id)),
    ...changed.filter((s) => s !== null),
  ])
  if (!editing) render()
}

function render(): void {
  const total = countTabs(sessions)
  byId('summary').textContent =
    sessions.length === 0
      ? ''
      : `${plural(total, 'tab')} in ${plural(sessions.length, 'list')}`
  byId('empty').hidden = sessions.length > 0
  byId('export').toggleAttribute('disabled', sessions.length === 0)
  listsElement.classList.toggle('only-one', sessions.length === 1)
  byId('find-duplicates').toggleAttribute('disabled', sessions.length === 0)

  const shown = searchSessions(sessions, search.value)
  const now = Date.now()
  const sections = bySite
    ? siteSections.render(shown, now)
    : renderSessions(shown, now)
  listsElement.replaceChildren(...sections.map((s) => s.section))
  if (sessions.length > 0 && shown.length === 0) {
    listsElement.append(
      el('p', { class: 'muted' }, 'No saved tabs match your search.'),
    )
  }
  duplicates.update(sessions, sections)
}

function renderSessions(
  shown: readonly SavedSession[],
  now: number,
): Section[] {
  if (startOfDay(now) !== drawnOn) {
    drawn = new WeakMap() // "Today" in the names is now "Yesterday"
    drawnOn = startOfDay(now)
  }
  return shown.map((list) => {
    const section = drawn.get(list) ?? renderSession(list, now)
    drawn.set(list, section)
    return { section, tabs: list.tabs.map((tab) => ({ list, tab })) }
  })
}

function renderSession(session: SavedSession, now: number): HTMLElement {
  const savedAt = formatSavedAt(session.createdAt, now)
  const details = [
    plural(session.tabs.length, 'tab'),
    session.name ? savedAt : '',
    session.locked ? 'Locked' : '',
  ]
    .filter(Boolean)
    .join(' · ')

  return el(
    'section',
    {
      class: 'list',
      'data-session': session.id,
      'aria-label': session.name || savedAt,
    },
    el(
      'div',
      { class: 'list-header' },
      el(
        'div',
        {},
        el('h2', { class: 'list-name' }, session.name || savedAt),
        el('p', { class: 'muted' }, details),
      ),
      el(
        'div',
        { class: 'list-actions' },
        button('restore', 'Restore all'),
        button('restore-window', 'Open in new window'),
        button('rename', 'Rename'),
        button('lock', session.locked ? 'Unlock' : 'Lock'),
        session.locked ? null : button('merge', 'Merge into…'),
        session.locked
          ? null
          : button('delete', 'Delete', { class: 'link-button danger' }),
      ),
    ),
    el('ul', { class: 'tabs' }, ...renderTabs(session)),
  )
}

/** The tabs, with a label above each run of tabs from one tab group. */
function renderTabs(session: SavedSession): HTMLElement[] {
  const items: HTMLElement[] = []
  let currentGroup: string | undefined
  for (const { tab, group } of tabsWithGroups(session)) {
    if (group && group.id !== currentGroup) items.push(renderGroupLabel(group))
    currentGroup = group?.id
    items.push(renderTab(session, tab, hostOf(tab.url), group))
  }
  return items
}

function renderGroupLabel(group: SavedGroup): HTMLElement {
  return el(
    'li',
    { class: 'group-label' },
    el('span', {
      class: 'dot',
      style: `--group-color: ${groupColorValues[group.color]}`,
    }),
    group.title || 'Tab group',
  )
}

/** A small text button in a list header; clicks are handled by the delegated listener. */
function button(
  action: string,
  label: string,
  extra: Record<string, string | boolean> = {},
): HTMLButtonElement {
  return el(
    'button',
    { class: 'link-button', type: 'button', 'data-action': action, ...extra },
    label,
  )
}

/** A saved tab; tabs from a tab group get a bar in the group's colour. */
function renderTab(
  list: SavedSession,
  tab: SavedTab,
  details: string,
  group?: SavedGroup,
): HTMLElement {
  return el(
    'li',
    {
      class: group ? 'tab in-group' : 'tab',
      'data-tab': tab.id,
      style: group && `--group-color: ${groupColorValues[group.color]}`,
    },
    el(
      'a',
      {
        class: 'tab-link',
        href: tab.url,
        'data-action': 'open',
        title: tab.url,
      },
      el('img', {
        class: 'favicon',
        src: faviconUrl(tab.url),
        alt: '',
        loading: 'lazy',
        width: 16,
        height: 16,
      }),
      el('span', { class: 'tab-title' }, tab.title),
    ),
    el('span', { class: 'tab-host' }, details),
    list.locked
      ? null
      : el(
          'button',
          {
            class: 'close',
            type: 'button',
            'data-action': 'remove',
            'aria-label': `Remove ${tab.title}`,
          },
          '×',
        ),
  )
}

// One listener for every list, so thousands of tabs don't need thousands of handlers.
listsElement.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>(
    '[data-action]',
  )
  const sessionId =
    target?.closest<HTMLElement>('[data-session]')?.dataset.session
  if (!target || !sessionId) return
  const tabId = target.closest<HTMLElement>('[data-tab]')?.dataset.tab ?? ''
  const session = sessions.find((s) => s.id === sessionId)

  switch (target.dataset.action) {
    case 'open': {
      // Ctrl/Cmd/Shift-click or a middle click open the link normally and
      // keep it in the list; a plain click restores it.
      const mouse = event as MouseEvent
      if (
        mouse.ctrlKey ||
        mouse.metaKey ||
        mouse.shiftKey ||
        mouse.button !== 0
      )
        return
      event.preventDefault()
      void act(() =>
        send('restore-tab', { sessionId, tabId, windowId, active: false }),
      )
      break
    }
    case 'remove': {
      const tab = session?.tabs.find((t) => t.id === tabId)
      if (session && tab) void removeTabs([{ list: session, tab }])
      break
    }
    case 'restore':
      void act(() =>
        send('restore-session', { sessionId, windowId, newWindow: false }),
      )
      break
    case 'restore-window':
      void act(() =>
        send('restore-session', { sessionId, windowId, newWindow: true }),
      )
      break
    case 'lock':
      void act(() =>
        send('lock-session', { sessionId, locked: !session?.locked }),
      )
      break
    case 'delete':
      if (
        session &&
        confirm(`Delete this list of ${plural(session.tabs.length, 'tab')}?`)
      ) {
        void act(() => send('delete-session', { sessionId }))
      }
      break
    case 'merge':
      if (session) void mergeList(session)
      break
    case 'rename':
      if (session) startRename(target.closest('section')!, session)
      break
  }
})

function startRename(section: HTMLElement, session: SavedSession): void {
  const heading = section.querySelector('.list-name')!
  const input = el('input', {
    class: 'name-input',
    value: session.name,
    placeholder: formatSavedAt(session.createdAt, Date.now()),
    'aria-label': 'List name',
    maxlength: 100,
  })
  editing = true
  heading.replaceWith(input)
  input.focus()
  input.select()

  let done = false
  const finish = async (save: boolean) => {
    if (done) return
    done = true
    editing = false
    drawn.delete(session) // it still holds the input
    if (save && input.value.trim() !== session.name) {
      await act(() =>
        send('rename-session', { sessionId: session.id, name: input.value }),
      )
    }
    render()
  }
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') void finish(true)
    if (event.key === 'Escape') void finish(false)
  })
  input.addEventListener('blur', () => void finish(true))
}

/** Removes tabs from their lists, and offers to undo it. */
function removeTabs(tabs: readonly ListedTab[]): Promise<void> {
  return act(async () => {
    const removed = await send('remove-tabs', {
      tabs: tabs.map(({ list, tab }) => ({
        sessionId: list.id,
        tabId: tab.id,
      })),
    })
    const count = removed.reduce((n, r) => n + r.tabIds.length, 0)
    if (count > 0)
      offerUndo(`Removed ${plural(count, 'tab')}.`, () =>
        send('put-back-tabs', { removed }),
      )
  })
}

/** Moves tabs to another list or within theirs, and offers to undo it. */
function moveTabs(
  from: string,
  tabIds: string[],
  to: string,
  place: Place,
): Promise<void> {
  return act(async () => {
    const moved = await send('move-tabs', { from, tabIds, to, place })
    const list = sessions.find((s) => s.id === to)
    offerUndo(
      from === to
        ? `Moved ${plural(tabIds.length, 'tab')}.`
        : `Moved ${plural(tabIds.length, 'tab')} to ${list ? nameOf(list) : 'the list'}.`,
      () => send('move-tabs-back', { moved }),
    )
  })
}

async function mergeList(list: SavedSession): Promise<void> {
  const others = sessions.filter((s) => s.id !== list.id)
  const to = await askMergeTarget(list, others, nameOf)
  const tabIds = list.tabs.map((t) => t.id)
  if (to) await moveTabs(list.id, tabIds, to, null)
}

function nameOf(list: SavedSession): string {
  return list.name || formatSavedAt(list.createdAt, Date.now())
}

function offerUndo(text: string, undo: () => Promise<unknown>): void {
  undoLast = undo
  byId('undo-text').textContent = text
  byId('undo-bar').hidden = false
}

byId('undo').addEventListener('click', () => {
  void act(async () => {
    try {
      await undoLast()
    } catch (error) {
      byId('undo-bar').hidden = false // to try again
      throw error
    }
  })
})

setUpTabDrag(listsElement, (...move) => void moveTabs(...move))

setUpToggle(byId('group-by-site'), 'saved', (on) => (bySite = on))
byId('group-by-site').addEventListener('click', render)

let searchTimer: ReturnType<typeof setTimeout> | undefined
search.addEventListener('input', () => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(render, 120)
})

// The other view of this tab; see the same button in the overview.
byId('show-overview').addEventListener('click', () =>
  location.replace('../overview/overview.html'),
)

const importFile = byId<HTMLInputElement>('import-file')
byId('import').addEventListener('click', () => importFile.click())
importFile.addEventListener('change', async () => {
  const file = importFile.files?.[0]
  importFile.value = ''
  if (!file) return
  await act(async () => {
    const { lists, tabs } = await send('import', { text: await file.text() })
    say(`Imported ${plural(tabs, 'tab')} in ${plural(lists, 'list')}.`)
  })
})

const exportDialog = byId<HTMLDialogElement>('export-dialog')
byId('export').addEventListener('click', () => exportDialog.showModal())
exportDialog.addEventListener('close', () => {
  const date = new Date().toISOString().slice(0, 10)
  if (exportDialog.returnValue === 'backup') {
    download(
      `lighttabs-${date}.json`,
      exportBackup(sessions, Date.now()),
      'application/json',
    )
  } else if (exportDialog.returnValue === 'text') {
    download(`lighttabs-${date}.txt`, exportText(sessions), 'text/plain')
  }
})

function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  el('a', { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Runs an action and shows its error, if any. Only the last one can be undone. */
async function act(action: () => Promise<unknown>): Promise<void> {
  say('')
  byId('undo-bar').hidden = true
  try {
    await action()
  } catch (error) {
    say(error instanceof Error ? error.message : String(error), true)
  }
}

function say(text: string, isError = false): void {
  message.textContent = text
  message.classList.toggle('error', isError)
}

async function main(): Promise<void> {
  // A search that began in the overview goes on here.
  search.value = new URLSearchParams(location.search).get('search') ?? ''
  windowId = (await chrome.windows.getCurrent()).id ?? windowId
  const shortcut = (await chrome.commands.getAll()).find(
    (c) => c.name === 'save-window',
  )?.shortcut
  if (shortcut) byId('save-shortcut').textContent = shortcut
  store.onChange((ids) => void reload(ids))
  await load()
}

main().catch((error: unknown) =>
  say(error instanceof Error ? error.message : String(error), true),
)
