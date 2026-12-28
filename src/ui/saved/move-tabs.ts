import type { Place, SavedSession } from '../../core/sessions.ts'
import { byId, el } from '../shared/dom.ts'

type Move = (from: string, tabIds: string[], to: string, place: Place) => void

/**
 * Dragging a saved tab moves it: between the tabs of its own list or another
 * one, or onto another list's title to put it at the end. Tabs of locked
 * lists can only move within theirs, but a locked list can get more.
 */
export function setUpTabDrag(lists: HTMLElement, move: Move): void {
  let dragged: { row: HTMLElement; list: HTMLElement; locked: boolean } | null =
    null
  /** Where the tab would go now, with what shows it. */
  let target: { list: HTMLElement; place: Place } | null = null

  const pointAt = (next: typeof target) => {
    for (const element of lists.querySelectorAll(
      '.drop-target, .drop-before, .drop-after',
    ))
      element.classList.remove('drop-target', 'drop-before', 'drop-after')
    target = next
    if (!next) return
    if (next.list !== dragged?.list) next.list.classList.add('drop-target')
    if (next.place)
      next.list
        .querySelector(`[data-tab="${CSS.escape(next.place.tabId)}"]`)
        ?.classList.add(next.place.after ? 'drop-after' : 'drop-before')
  }

  const targetAt = (event: DragEvent): typeof target => {
    const element = event.target as Element
    const list = element.closest<HTMLElement>('.list')
    if (!list || !dragged || (dragged.locked && list !== dragged.list))
      return null
    const row = element.closest<HTMLElement>('.tab')
    if (row === dragged.row) return null
    if (row?.dataset.tab) {
      const { top, height } = row.getBoundingClientRect()
      const after = event.clientY > top + height / 2
      return { list, place: { tabId: row.dataset.tab, after } }
    }
    return list === dragged.list ? null : { list, place: null }
  }

  lists.addEventListener('dragstart', (event) => {
    const row = (event.target as Element).closest<HTMLElement>('.tab')
    const list = row?.closest<HTMLElement>('.list')
    // Grouped by site, the tabs aren't in their lists.
    if (!row?.dataset.tab || !list?.dataset.session || !event.dataTransfer)
      return
    const locked = !row.querySelector('[data-action="remove"]')
    dragged = { row, list, locked }
    // Not as a link: Brave opens those in split view near the window's edges.
    event.dataTransfer.clearData()
    event.dataTransfer.setData('application/x-lighttabs', row.dataset.tab)
    event.dataTransfer.effectAllowed = 'move'
  })

  const dragTo = (event: DragEvent) => {
    if (!dragged) return
    pointAt(targetAt(event))
    if (!target || !event.dataTransfer) return
    event.preventDefault() // allows the drop
    event.dataTransfer.dropEffect = 'move'
  }
  // On the whole page, to know when the pointer leaves the lists. Entering a
  // row sends no dragover for a moment: a quick drop needs dragenter too.
  document.addEventListener('dragenter', dragTo)
  document.addEventListener('dragover', dragTo)

  document.addEventListener('drop', (event) => {
    if (dragged && target) event.preventDefault()
  })

  // Moved when the drag ends, not on drop: the drop event doesn't always
  // arrive, but the end says whether it was dropped on a list.
  document.addEventListener('dragend', (event) => {
    const from = dragged?.list.dataset.session
    const tabId = dragged?.row.dataset.tab
    const to = target?.list.dataset.session
    if (from && tabId && to && event.dataTransfer?.dropEffect === 'move')
      move(from, [tabId], to, target?.place ?? null)
    pointAt(null)
    dragged = null
  })
}

/** Asks which list to merge a list into; null when cancelled. */
export function askMergeTarget(
  source: SavedSession,
  others: readonly SavedSession[],
  describe: (list: SavedSession) => string,
): Promise<string | null> {
  const dialog = byId<HTMLDialogElement>('merge-dialog')
  const choice = byId<HTMLSelectElement>('merge-into')
  byId('merge-text').textContent =
    `Moves all tabs of “${describe(source)}” to the end of another list.`
  choice.replaceChildren(
    ...others.map((l) => el('option', { value: l.id }, describe(l))),
  )
  dialog.returnValue = '' // Escape leaves the last answer in it
  dialog.showModal()
  return new Promise((resolve) => {
    dialog.addEventListener(
      'close',
      () => resolve(dialog.returnValue === 'merge' ? choice.value : null),
      { once: true },
    )
  })
}
