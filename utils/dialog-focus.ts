const focusableSelector = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',')

const visibleFocusableElements = (dialog: HTMLDialogElement) =>
  Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
    .filter(element => element.getClientRects().length > 0 && element.getAttribute('aria-hidden') !== 'true')

export const trapDialogFocus = (event: KeyboardEvent, dialog: HTMLDialogElement | null) => {
  if (event.key !== 'Tab' || !dialog?.open) return
  const focusable = visibleFocusableElements(dialog)
  if (!focusable.length) {
    event.preventDefault()
    dialog.focus()
    return
  }

  const first = focusable[0]!
  const last = focusable[focusable.length - 1]!
  const active = document.activeElement
  if (event.shiftKey && (active === first || !dialog.contains(active))) {
    event.preventDefault()
    last.focus()
  }
  else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
    event.preventDefault()
    first.focus()
  }
}
