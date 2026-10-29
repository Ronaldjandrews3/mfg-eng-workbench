import { useEffect, useState } from 'react'

/**
 * Tracks whether an element's content is wider than its box (i.e. it scrolls horizontally).
 * Returns a callback ref, so it also works for elements that mount later (e.g. after an empty state).
 */
export function useOverflowX<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null)
  const [overflows, setOverflows] = useState(false)
  useEffect(() => {
    if (!el) {
      setOverflows(false)
      return
    }
    const check = () => setOverflows(el.scrollWidth > el.clientWidth + 1)
    check()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', check)
      return () => window.removeEventListener('resize', check)
    }
    const ro = new ResizeObserver(check)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => ro.disconnect()
  }, [el])
  return [setEl, overflows] as const
}
