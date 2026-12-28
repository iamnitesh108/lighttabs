import type { SavedSession } from '../../core/sessions.ts'
import { byId, el } from '../shared/dom.ts'

type Move = (from: string, tabIds: string[], to: string) => void

/**
 * Dragging a saved tab onto another list moves it there. Tabs of locked
 * lists stay where they are, but a locked list can get more.
 */
export function setUpTabDrag(lists: HTMLElement, move: Move): void {
  let dragged: { from: string; tabId: string } | null = null
  let target: HTMLElement | null = null

  const pointAt = (list: HTMLElement | null) => {
    if (list === target) return
    target?.classList.remove('drop-target')
    list?.classList.add('drop-target')
    target = list
  }

  lists.addEventListener('dragstart', (event) => {
    const row = (event.target as Element).closest<HTMLElement>('.tab')
    const from = row?.closest<HTMLElement>('.list')?.dataset.session
    const canMove = row?.querySelector('[data-action="remove"]')
    if (!row?.dataset.tab || !from || !canMove || !event.dataTransfer) return
    dragged = { from, tabId: row.dataset.tab }
    // Not as a link: Brave opens those in split view near the window's edges.
    event.dataTransfer.clearData()
    event.dataTransfer.setData('application/x-lighttabs', row.dataset.tab)
    event.dataTransfer.effectAllowed = 'move'
  })

  const dragTo = (event: DragEvent) => {
    if (!dragged) return
    const list = (event.target as Element).closest<HTMLElement>('.list')
    pointAt(list?.dataset.session === dragged.from ? null : list)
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
    const to = target?.dataset.session
    if (dragged && to && event.dataTransfer?.dropEffect === 'move')
      move(dragged.from, [dragged.tabId], to)
    dragged = null
    pointAt(null)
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
