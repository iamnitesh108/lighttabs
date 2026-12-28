import { describe, expect, it } from 'vitest'
import { TabContainers } from '../../src/background/tab-containers.ts'
import type { ContainerIds } from '../../src/core/containers.ts'
import { FakeBrowser, MemoryValue } from '../support/fakes.ts'

function setup(available = true) {
  const ids = new MemoryValue<ContainerIds>()
  const containers = new TabContainers(ids, available)
  const tab = new FakeBrowser().addTab()
  const containerOf = async (id: number) =>
    (await containers.place([{ ...tab, id }]))[0].container
  return { containers, ids, tab, containerOf }
}

describe('TabContainers', () => {
  it('knows the container of a tab once its page has said it', async () => {
    const { containers, tab, containerOf } = setup()
    expect(await containerOf(tab.id)).toBeNull()
    await containers.seen(tab.id, 'work')
    expect(await containerOf(tab.id)).toBe('work')
  })

  it('follows a tab to its new id, and forgets it once closed', async () => {
    const { containers, tab, containerOf } = setup()
    await containers.seen(tab.id, 'work')
    await containers.tabReplaced(900, tab.id)
    expect(await containerOf(tab.id)).toBeNull()
    expect(await containerOf(900)).toBe('work')
    await containers.tabClosed(900)
    expect(await containerOf(900)).toBeNull()
  })

  it('changes nothing when a tab it never knew closes', async () => {
    const { containers, ids, tab } = setup()
    await containers.seen(tab.id, 'work')
    const before = ids.value
    await containers.tabClosed(900)
    expect(ids.value).toBe(before)
  })

  it('counts all tabs as in one place in browsers without containers', async () => {
    const { tab, containerOf } = setup(false)
    expect(await containerOf(tab.id)).toBe('')
  })
})
