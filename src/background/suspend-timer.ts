import type { Alarm } from './ports.ts'

/** What the timer needs from the suspender. */
export interface DueTabs {
  /** Suspends the tabs that are due. */
  runTimer(): Promise<unknown>
  /** When a tab is next due (it may be in the past), or null if none will be. */
  nextCheckAt(): Promise<number | null>
}

/** Checks are at least this far apart, so tabs due close together share one. */
const minGapMs = 60_000

/**
 * Wakes the service worker when a tab is due to be suspended, instead of at
 * a fixed interval, so that it can sleep in between.
 *
 * Leaving a tab never needs an earlier alarm than the one already set: that
 * one was set for a tab left before it. An alarm that turns out too early
 * (the tab was used again) only plans the next one. What can make a tab due
 * sooner, like new settings or a tab that stops playing, calls checkSoon.
 */
export class SuspendTimer {
  private readonly tabs: DueTabs
  private readonly alarm: Alarm
  private readonly now: () => number
  /** Changes to the alarm, one at a time, so an older plan can't undo a newer one. */
  private tail: Promise<void> = Promise.resolve()

  constructor(tabs: DueTabs, alarm: Alarm, now: () => number) {
    this.tabs = tabs
    this.alarm = alarm
    this.now = now
  }

  /** The alarm fired: suspends what's due and plans the next check. */
  async run(): Promise<void> {
    try {
      await this.tabs.runTimer()
    } finally {
      await this.plan()
    }
  }

  /** Sets the alarm for the next tab that's due; none if there's no such tab. */
  plan(): Promise<void> {
    return this.inTurn(() => this.setNext())
  }

  /** A tab started its idle time: makes sure a check is planned. */
  tabLeft(): Promise<void> {
    return this.inTurn(async () => {
      if ((await this.alarm.time()) === null) await this.setNext()
    })
  }

  /** A tab may be due sooner than planned: checks in a minute, unless it's about to. */
  checkSoon(): Promise<void> {
    return this.inTurn(async () => {
      const soon = this.now() + minGapMs
      const planned = await this.alarm.time()
      if (planned === null || planned > soon) await this.alarm.set(soon)
    })
  }

  private async setNext(): Promise<void> {
    const next = await this.tabs.nextCheckAt()
    if (next === null) await this.alarm.clear()
    else await this.alarm.set(Math.max(next, this.now() + minGapMs))
  }

  private inTurn(task: () => Promise<void>): Promise<void> {
    const result = this.tail.then(task)
    // The next change still runs if one fails; the caller sees the error.
    this.tail = result.catch(() => {})
    return result
  }
}
