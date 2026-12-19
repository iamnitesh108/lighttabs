import { describe, expect, it } from 'vitest'
import { ActivityTracker } from '../../src/background/activity-tracker.ts'
import { Pages } from '../../src/background/pages.ts'
import { SuspendTimer } from '../../src/background/suspend-timer.ts'
import { Suspender } from '../../src/background/suspender.ts'
import { VideoTimes } from '../../src/background/video-times.ts'
import type { Settings } from '../../src/core/settings.ts'
import {
  Clock,
  FakeBrowser,
  MemoryActivity,
  MemoryAlarm,
  MemorySettings,
  testOrigin,
} from '../support/fakes.ts'

function setup(changes: Partial<Settings> = {}) {
  const clock = new Clock()
  const browser = new FakeBrowser()
  const activity = new ActivityTracker(new MemoryActivity(), clock.now)
  const settings = new MemorySettings({
    suspendAfterMinutes: 30,
    clickToLoad: false,
    ...changes,
  })
  const network = { online: true }
  const suspender = new Suspender({
    browser,
    activity,
    settings,
    pages: new Pages(browser, testOrigin),
    now: clock.now,
    isOnline: () => network.online,
    cpuCores: 4,
    videos: new VideoTimes(browser, settings),
  })
  const alarm = new MemoryAlarm()
  const timer = new SuspendTimer(suspender, alarm, clock.now)
  /** Minutes until the alarm, or null if none is set. */
  const wait = () =>
    alarm.when === null ? null : (alarm.when - clock.time) / 60_000
  /** Moves the clock to the alarm and lets it fire. */
  const fire = async () => {
    clock.time = alarm.when!
    alarm.when = null
    await timer.run()
  }
  return {
    clock,
    browser,
    activity,
    settings,
    network,
    alarm,
    timer,
    wait,
    fire,
  }
}

describe('SuspendTimer', () => {
  it('wakes when the first tab is due, then when the next one is', async () => {
    const { clock, browser, activity, timer, wait, fire } = setup()
    browser.addTab({ active: true })
    const first = browser.addTab()
    await activity.tabCreated(first.id)
    clock.advanceMinutes(10)
    const second = browser.addTab()
    await activity.tabCreated(second.id)

    await timer.plan()
    expect(wait()).toBe(20)
    await fire()
    expect(browser.byUrl(first.url).discarded).toBe(true)
    expect(browser.byUrl(second.url).discarded).toBe(false)
    expect(wait()).toBe(10)
    await fire()
    expect(browser.byUrl(second.url).discarded).toBe(true)
    expect(wait()).toBe(null) // only the tab in front is left
  })

  it('sets no alarm when switched off', async () => {
    const { browser, timer, wait } = setup({ suspendAfterMinutes: 0 })
    browser.addTab()
    await timer.plan()
    expect(wait()).toBe(null)
  })

  it('plans a check when a tab is left, and keeps one already planned', async () => {
    const { clock, browser, timer, wait } = setup()
    browser.addTab()
    await timer.tabLeft()
    expect(wait()).toBe(30)
    clock.advanceMinutes(10)
    await timer.tabLeft()
    expect(wait()).toBe(20)
  })

  it('waits at least a minute between checks', async () => {
    const { clock, browser, activity, timer, wait } = setup()
    const tab = browser.addTab()
    await activity.tabCreated(tab.id)
    clock.advanceMinutes(60)
    await timer.plan()
    expect(wait()).toBe(1)
  })

  it('leaves a playing tab alone, and suspends it soon after it stops', async () => {
    const { clock, browser, activity, timer, wait, fire } = setup()
    const tab = browser.addTab({ audible: true })
    await activity.tabCreated(tab.id)
    await timer.plan()
    expect(wait()).toBe(null)

    clock.advanceMinutes(60)
    browser.byUrl(tab.url).audible = false
    await timer.checkSoon()
    expect(wait()).toBe(1)
    await fire()
    expect(browser.byUrl(tab.url).discarded).toBe(true)
  })

  it('checks again within a minute after the settings change', async () => {
    const { browser, settings, timer, wait, fire } = setup()
    browser.addTab()
    await timer.plan()
    await settings.update({ suspendAfterMinutes: 15 })
    await timer.checkSoon()
    expect(wait()).toBe(1)
    await fire()
    expect(wait()).toBe(14)
  })

  it('keeps looking while offline', async () => {
    const { clock, browser, activity, network, timer, wait, fire } = setup()
    const tab = browser.addTab()
    await activity.tabCreated(tab.id)
    clock.advanceMinutes(60)
    network.online = false
    await timer.plan()
    expect(wait()).toBe(5)
    await fire()
    expect(browser.byUrl(tab.url).discarded).toBe(false)
    network.online = true
    await fire()
    expect(browser.byUrl(tab.url).discarded).toBe(true)
  })

  it('checks soon for a suspended-tab page that is still loaded', async () => {
    const { browser, timer, wait, fire } = setup({ suspendAfterMinutes: 0 })
    const tab = browser.addTab({ placeholder: true })
    await timer.plan()
    expect(wait()).toBe(1)
    await fire()
    expect(browser.byUrl(tab.url).discarded).toBe(true)
    expect(wait()).toBe(null)
  })

  it('plans the next check even when a run fails', async () => {
    const { browser, clock } = setup()
    browser.addTab()
    const alarm = new MemoryAlarm()
    const failing = {
      runTimer: () => Promise.reject(new Error('no')),
      nextCheckAt: async () => clock.time + 5 * 60_000,
    }
    const timer = new SuspendTimer(failing, alarm, clock.now)
    await expect(timer.run()).rejects.toThrow('no')
    expect(alarm.when).toBe(clock.time + 5 * 60_000)
  })
})
