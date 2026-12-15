type DropdownLayout = {
  align?: 'start' | 'end'
  minWidth?: number
  maxHeight?: number
}

// Mount only while open. A top-layer popover also works inside dialogs and scrolling tables.
export function mountDropdown(anchor: HTMLElement, panel: HTMLElement, close: () => void, {
  align = 'start', minWidth = 192, maxHeight = 280,
}: DropdownLayout = {}) {
  // The on-screen keyboard can shrink or pan the viewport while a search field has focus.
  const viewport = window.visualViewport
  let rect: DOMRect
  const position = () => {
    rect = anchor.getBoundingClientRect()
    const x = viewport?.offsetLeft ?? 0
    const y = viewport?.offsetTop ?? 0
    const right = x + (viewport?.width ?? window.innerWidth) - 8
    const bottom = y + (viewport?.height ?? window.innerHeight) - 8
    const above = Math.min(bottom, rect.top - 4)
    const below = Math.max(y + 8, rect.bottom + 4)
    const spaceAbove = above - y - 8
    const spaceBelow = bottom - below
    const upwards = spaceBelow < maxHeight && spaceAbove > spaceBelow
    const width = Math.min(Math.max(rect.width, minWidth), right - x - 8)
    const left = align === 'end' ? rect.right - width : rect.left
    Object.assign(panel.style, {
      left: `${Math.max(x + 8, Math.min(left, right - width))}px`,
      width: `${width}px`,
      top: upwards ? 'auto' : `${below}px`,
      bottom: upwards ? `${window.innerHeight - above}px` : 'auto',
      maxHeight: `${Math.min(maxHeight, upwards ? spaceAbove : spaceBelow)}px`,
    })
  }
  position()
  panel.showPopover?.()

  const outside = (event: Event) => {
    const target = event.target as Node
    if (!anchor.contains(target) && !panel.contains(target)) close()
  }
  const onMove = () => {
    const field = document.activeElement
    if (field?.tagName === 'INPUT' && (field === anchor || panel.contains(field))) position()
    else close()
  }
  const onScroll = (event: Event) => {
    if (event.target === panel) return
    // A scroll queued before opening may arrive after the click.
    const current = anchor.getBoundingClientRect()
    if (current.top !== rect.top || current.left !== rect.left) onMove()
  }
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('focusin', outside, true)
  document.addEventListener('scroll', onScroll, true)
  window.addEventListener('resize', onMove)
  viewport?.addEventListener('resize', position)
  viewport?.addEventListener('scroll', position)
  return () => {
    document.removeEventListener('pointerdown', outside, true)
    document.removeEventListener('focusin', outside, true)
    document.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('resize', onMove)
    viewport?.removeEventListener('resize', position)
    viewport?.removeEventListener('scroll', position)
  }
}

export function revealDropdownItem(list: HTMLElement | null, index: number) {
  const option = list?.children[index] as HTMLElement | undefined
  if (!list || !option) return
  const bottom = option.offsetTop + option.offsetHeight
  if (option.offsetTop < list.scrollTop) list.scrollTop = option.offsetTop
  else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight
}
