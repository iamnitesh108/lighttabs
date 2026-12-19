import type { Alarm } from '../background/ports.ts'

/** One named browser alarm that fires once, also when the worker is asleep. */
export class ChromeAlarm implements Alarm {
  private readonly name: string

  constructor(name: string) {
    this.name = name
  }

  async time(): Promise<number | null> {
    return (await chrome.alarms.get(this.name))?.scheduledTime ?? null
  }

  set(when: number): Promise<void> {
    return chrome.alarms.create(this.name, { when })
  }

  async clear(): Promise<void> {
    await chrome.alarms.clear(this.name)
  }
}
