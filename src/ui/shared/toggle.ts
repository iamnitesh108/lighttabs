/**
 * A button that turns a way of showing the page on or off. The choice is
 * kept in the page's localStorage: it only changes how this page looks, and
 * it's read at once, before the first draw.
 */
export function setUpToggle(
  button: HTMLElement,
  page: 'overview' | 'saved',
  apply: (on: boolean) => void,
): void {
  const key = `${page}-${button.id}`
  const show = (on: boolean) => {
    button.setAttribute('aria-pressed', String(on))
    apply(on)
  }
  show(localStorage.getItem(key) === 'true')
  button.addEventListener('click', () => {
    const on = button.getAttribute('aria-pressed') !== 'true'
    localStorage.setItem(key, String(on))
    show(on)
  })
}
