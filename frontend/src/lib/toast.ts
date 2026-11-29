/**
 * Small themed toast. Styles live in globals.css (.vt-toast) so they follow the active theme.
 * Toasts stack in one polite live region so screen readers announce them.
 */
export function toast(message: string, duration = 3000) {
  if (typeof document === 'undefined') return
  let region = document.getElementById('vt-toasts')
  if (!region) {
    region = document.createElement('div')
    region.id = 'vt-toasts'
    region.setAttribute('role', 'status')
    region.setAttribute('aria-live', 'polite')
    document.body.appendChild(region)
  }
  const el = document.createElement('div')
  el.className = 'vt-toast'
  el.textContent = message
  region.appendChild(el)
  setTimeout(() => {
    el.classList.add('vt-toast-out')
    setTimeout(() => el.remove(), 250)
  }, duration)
}
