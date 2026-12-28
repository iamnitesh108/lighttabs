import type { ContainerIds } from '../core/containers.ts'
import { withContainers } from '../core/containers.ts'
import type { TabInfo } from '../core/tab.ts'
import type { ValueStore } from './ports.ts'

/**
 * Remembers which Brave container tabs are in. A tab's suspended-tab page
 * says so (see core/containers.ts), and the tab stays in that container
 * until it's closed.
 *
 * Changes are made in the order they arrive: a tab is discarded, and gets a
 * new id, right after its page said where it is.
 */
export class TabContainers {
  private readonly ids: ValueStore<ContainerIds>
  /** Whether this browser has containers at all. */
  private readonly available: boolean

  constructor(ids: ValueStore<ContainerIds>, available: boolean) {
    this.ids = ids
    this.available = available
  }

  seen(tabId: number, id: string): Promise<void> {
    return this.ids.update((all) => ({ ...all, [tabId]: id }))
  }

  /** Adds the container to tabs, where it's known. */
  async place(tabs: readonly TabInfo[]): Promise<TabInfo[]> {
    if (!this.available) return withContainers(tabs, null)
    return withContainers(tabs, (await this.ids.get()) ?? {})
  }

  tabClosed(tabId: number): Promise<void> {
    // Most tabs were never suspended: then nothing changes.
    return this.ids.update((all = {}) =>
      all[tabId] ? without(all, tabId) : all,
    )
  }

  /** The browser gave a tab a new id (it was suspended). */
  tabReplaced(added: number, removed: number): Promise<void> {
    return this.ids.update((all = {}) =>
      all[removed] ? { ...without(all, removed), [added]: all[removed] } : all,
    )
  }
}

function without(all: ContainerIds, tabId: number): ContainerIds {
  const { [tabId]: _removed, ...rest } = all
  return rest
}
