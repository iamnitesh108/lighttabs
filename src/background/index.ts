// The service worker: builds the services with their real dependencies and
// connects them to browser events. Listeners are registered synchronously
// at the top level, as Manifest V3 requires: the browser starts this worker
// on demand, and only listeners registered right away receive the event.

import type { ContainerIds } from '../core/containers.ts'
import { tabContainersKey } from '../core/containers.ts'
import { duplicateTabs } from '../core/duplicates.ts'
import { placeholderPath } from '../core/placeholder.ts'
import type { Arrangement } from '../core/overview.ts'
import { arrangementKey } from '../core/overview.ts'
import { isBrave } from '../platform/brave.ts'
import { ActivityStore } from '../platform/activity-store.ts'
import { ChromeAlarm } from '../platform/chrome-alarm.ts'
import { ChromeBrowser } from '../platform/browser.ts'
import { ChromeBadge } from '../platform/chrome-badge.ts'
import { createMenus } from '../platform/context-menus.ts'
import { SessionStore } from '../platform/session-store.ts'
import { SessionValue } from '../platform/session-value.ts'
import { SettingsStore } from '../platform/settings-store.ts'
import type { Message } from '../shared/messages.ts'
import { ActivityTracker } from './activity-tracker.ts'
import { Badge } from './badge.ts'
import { actionOf, menus } from './menus.ts'
import { OverviewOrder } from './overview-order.ts'
import { OverviewToggle } from './overview-toggle.ts'
import { Pages } from './pages.ts'
import type { Handlers } from './router.ts'
import { route } from './router.ts'
import { Suspender } from './suspender.ts'
import { SuspendTimer } from './suspend-timer.ts'
import type { Target } from './tab-actions.ts'
import { tabActions } from './tab-actions.ts'
import { TabContainers } from './tab-containers.ts'
import { TabSaver } from './tab-saver.ts'

const timerAlarm = 'suspend-timer'
const autoSaveAlarm = 'auto-save'
const now = () => Date.now()

const browser = new ChromeBrowser(chrome.runtime.getURL(placeholderPath))
const settings = new SettingsStore()
const sessions = new SessionStore()
const activity = new ActivityTracker(new ActivityStore(), now)
const pages = new Pages(browser, chrome.runtime.getURL(''))
const suspender = new Suspender({
  browser,
  activity,
  settings,
  pages,
  now,
  isOnline: () => navigator.onLine,
  cpuCores: navigator.hardwareConcurrency,
})
const timer = new SuspendTimer(suspender, new ChromeAlarm(timerAlarm), now)
const badge = new Badge(browser, settings, new ChromeBadge())
const saver = new TabSaver({
  browser,
  sessions,
  settings,
  pages,
  now,
  makeId: () => crypto.randomUUID(),
})

const overview = new OverviewToggle(
  browser,
  pages,
  new SessionValue<Record<string, Target>>('overview-opened-from'),
)
const overviewOrder = new OverviewOrder(
  browser,
  new SessionValue<Arrangement>(arrangementKey),
)
const containers = new TabContainers(
  new SessionValue<ContainerIds>(tabContainersKey),
  isBrave(),
)
const actions = tabActions(suspender, saver, pages, overview)

const handlers: Handlers = {
  'tab-status': ({ tabId }) => suspender.status(tabId),
  'opened-from': async ({ windowId }) => {
    const tab = await overview.openedFrom(windowId)
    return tab && { tabId: tab.id, groupId: tab.groupId }
  },
  'suspend-tab': async ({ tabId }) => (await suspender.suspendTab(tabId), null),
  // Jobs over many tabs reply once they've started, so the page can say
  // what's happening right away.
  'suspend-others': async ({ windowId }) => {
    const { count } = await suspender.suspendOthers(windowId)
    return { count }
  },
  'suspend-group': async ({ groupId }) => {
    const { count } = await suspender.suspendGroup(groupId)
    return { count }
  },
  'unsuspend-tab': async ({ tabId }) => (
    await suspender.unsuspendTab(tabId),
    null
  ),
  'unsuspend-all': async ({ windowId }) => {
    const { count } = await suspender.unsuspendAll(windowId)
    return { count }
  },
  'toggle-site': async ({ tabId }) => ({
    excluded: await suspender.toggleSite(tabId),
  }),
  'toggle-pause': async ({ tabId }) => {
    const paused = await activity.togglePause(tabId)
    if (!paused) await timer.checkSoon()
    return { paused }
  },
  'save-tab': async ({ tabId }) => ({ saved: await saver.saveTab(tabId) }),
  'save-window': async ({ windowId }) => ({
    saved: await saver.saveWindow(windowId),
  }),
  'save-group': async ({ groupId, windowId }) => ({
    saved: await saver.saveGroup(groupId, windowId),
  }),
  'save-all-windows': async ({ windowId }) => ({
    saved: await saver.saveAllWindows(windowId),
  }),
  'mute-tab': async ({ tabId }) => (await browser.setMuted(tabId, true), null),
  'unmute-tab': async ({ tabId }) => (
    await browser.setMuted(tabId, false),
    null
  ),
  'close-tab': async ({ tabId }) => (await browser.removeTabs([tabId]), null),
  'close-duplicates': async () => {
    const duplicates = duplicateTabs(
      await containers.place(await browser.queryTabs()),
    )
    await browser.removeTabs(duplicates.map((t) => t.id))
    return { count: duplicates.length }
  },
  'container-seen': async ({ tabId, id }) => (
    await containers.seen(tabId, id),
    null
  ),
  'open-new-tab': async ({ windowId }) => {
    await browser.createTab({ windowId, active: true })
    await browser.focusWindow(windowId)
    return null
  },
  'arrange-cards': async ({ tabIds }) => (
    await overviewOrder.arrangeCards(tabIds),
    null
  ),
  'arrange-items': async ({ keys }) => (
    await overviewOrder.arrangeItems(keys),
    null
  ),
  'reset-arrangement': async () => (await overviewOrder.reset(), null),
  'restore-session': async ({ sessionId, windowId, newWindow }) => (
    await saver.restoreSession(sessionId, windowId, newWindow),
    null
  ),
  'restore-tab': async ({ sessionId, tabId, windowId, active }) => (
    await saver.restoreTab(sessionId, tabId, windowId, active),
    null
  ),
  'remove-tabs': ({ tabs }) => saver.removeTabs(tabs),
  'put-back-tabs': async ({ removed }) => (await saver.putBack(removed), null),
  'move-tabs': ({ from, tabIds, to, place }) =>
    saver.moveTabs(from, tabIds, to, place),
  'move-tabs-back': async ({ moved }) => (await saver.moveBack(moved), null),
  'delete-session': async ({ sessionId }) => (
    await saver.deleteSession(sessionId),
    null
  ),
  'rename-session': async ({ sessionId, name }) => (
    await saver.renameSession(sessionId, name),
    null
  ),
  'lock-session': async ({ sessionId, locked }) => (
    await saver.lockSession(sessionId, locked),
    null
  ),
  import: ({ text }) => saver.import(text),
  'update-settings': ({ patch }) => settings.update(patch),
}

chrome.runtime.onMessage.addListener(
  (message: Message, sender, sendResponse) => {
    // Only this extension's own pages may send commands.
    if (sender.id !== chrome.runtime.id) return false
    route(handlers, message).then(sendResponse)
    return true // the reply is sent asynchronously
  },
)

chrome.runtime.onInstalled.addListener(async () => {
  await activity.reset(await browser.queryTabs())
  await timer.plan()
  await badge.update()
  await createMenus(menus)
  // A copy loaded from another folder is a new install with a new id.
  await suspender.adoptForeignPlaceholders()
  // Suspended tabs say which container they are in when their page loads.
  if (isBrave()) await suspender.redrawIcons()
})

chrome.runtime.onStartup.addListener(async () => {
  await activity.reset(await browser.queryTabs())
  await timer.plan()
  await badge.update()
  await suspender.redrawIcons()
  await suspender.adoptForeignPlaceholders()
})

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === timerAlarm) void timer.run()
  if (alarm.name === autoSaveAlarm) void saver.saveUnusedTabs()
})

// The badge only changes when tabs are suspended, loaded, opened or closed.
chrome.tabs.onCreated.addListener(async (tab) => {
  // Reopening a closed window brings its tabs back unloaded.
  if (tab.discarded) badge.scheduleUpdate()
  if (tab.id === undefined) return
  await activity.tabCreated(tab.id)
  await timer.tabLeft()
})
chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  void suspender.tabOpened(tabId)
  const left = await activity.tabActivated(tabId, windowId)
  if (left !== undefined) await suspender.settle(left)
  await timer.tabLeft()
})
chrome.tabs.onUpdated.addListener((tabId, change, tab) => {
  if (change.status === 'complete') {
    void activity.tabNavigated(tabId)
    // In case a suspended-tab page isn't discarded once its icon shows.
    if (!tab.active && pages.isOwnPage(tab.url ?? '')) void timer.checkSoon()
  }
  // The tab may have been due already, kept loaded only by this.
  if (
    change.audible === false ||
    change.pinned === false ||
    change.autoDiscardable === true
  )
    void timer.checkSoon()
  if (change.favIconUrl) void suspender.settle(tabId)
  if (change.url || change.discarded !== undefined) badge.scheduleUpdate()
  if (change.url) void suspender.adoptIfForeign(tabId)
})
chrome.tabs.onRemoved.addListener((tabId) => {
  void activity.tabClosed(tabId)
  void containers.tabClosed(tabId)
  badge.scheduleUpdate()
})
chrome.tabs.onReplaced.addListener((added, removed) => {
  void activity.tabReplaced(added, removed)
  void containers.tabReplaced(added, removed)
  void overviewOrder.tabReplaced(added, removed)
  void overview.tabReplaced(added, removed)
  badge.scheduleUpdate()
})
settings.onChange(() => {
  badge.scheduleUpdate()
  void timer.checkSoon()
})

chrome.action.onClicked.addListener((tab) => runAction('open-overview', tab))
chrome.commands.onCommand.addListener((command, tab) => runAction(command, tab))
chrome.contextMenus.onClicked.addListener((info, tab) =>
  runAction(actionOf(String(info.menuItemId)), tab),
)

/** Runs what the toolbar icon, a shortcut or a menu item does, on the tab it was used on. */
async function runAction(name: string, tab?: chrome.tabs.Tab): Promise<void> {
  if (tab?.id === undefined || !(name in actions)) return
  const target: Target = { tabId: tab.id, windowId: tab.windowId }
  try {
    await actions[name as keyof typeof actions](target)
  } catch (error) {
    // Shortcuts and menus have no page to show a message in; the action
    // simply doesn't happen.
    console.warn('LightTabs', name, error)
  }
}

// Without this listener the browser would update the extension right away,
// closing suspended-tab pages that are on screen. With it, the update waits
// for the next browser restart unless no such page is open.
chrome.runtime.onUpdateAvailable.addListener(async () => {
  if (await suspender.prepareForUpdate()) chrome.runtime.reload()
})

/**
 * Saving unused tabs counts in days, so once a day is enough, and puts that
 * day's tabs in one list. The browser keeps alarms across restarts and runs
 * a missed one soon after starting.
 */
async function ensureAutoSave(): Promise<void> {
  if (!(await chrome.alarms.get(autoSaveAlarm))) {
    await chrome.alarms.create(autoSaveAlarm, { periodInMinutes: 24 * 60 })
  }
}

// The worker can start for any event (not only install or startup): make
// sure the alarm exists in every case.
void ensureAutoSave()
