import { useCallback, useEffect, useRef, useState } from "react"

const obstructionSelector =
  '[aria-modal="true"], dialog[open], [data-bottom-nav-obstruction="true"]'
const editableSelector =
  'textarea, select, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="range"]):not([type="color"])'

export function useNavigationVisibility(pathname?: string) {
  const [hidden, setHidden] = useState(false)
  const [compact, setCompact] = useState(false)
  const resetRef = useRef<() => void>(() => {})
  const expand = useCallback(() => resetRef.current(), [])

  useEffect(() => {
    const mobile = window.matchMedia("(max-width: 700px)")
    const viewport = window.visualViewport
    let previousY = window.scrollY
    let travel = 0
    let scrollCompact = false
    let scrollIntent = false
    let frame = 0
    let previousWidth = window.innerWidth

    setHidden(false)
    setCompact(false)

    const update = () => {
      frame = 0
      // Clamp overscroll so iOS rubber-banding doesn't reverse the direction.
      const maxY = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      )
      const y = Math.min(maxY, Math.max(0, window.scrollY))
      const delta = y - previousY
      const focused = document.activeElement
      const editing = !!focused?.matches(editableSelector)
      const zoomed = !!viewport && viewport.scale > 1.05
      const keyboard = !!viewport && window.innerHeight - viewport.height > 150

      if (delta !== 0 && scrollIntent) {
        if (Math.sign(delta) !== Math.sign(travel)) travel = 0
        travel += delta
      }
      previousY = y

      if (y < 120 || maxY - y < 24) {
        scrollCompact = false
        travel = 0
      } else if (scrollIntent && travel > 28) {
        scrollCompact = true
        travel = 0
      } else if (scrollIntent && travel < -12) {
        scrollCompact = false
        travel = 0
      }

      const nextHidden =
        editing ||
        zoomed ||
        keyboard ||
        !!document.querySelector(obstructionSelector)
      setHidden(nextHidden)
      setCompact(mobile.matches && scrollCompact)
    }

    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update)
    }
    const reset = () => {
      previousY = window.scrollY
      travel = 0
      scrollCompact = false
      scrollIntent = false
      setCompact(false)
      schedule()
    }
    const resize = () => {
      // Browser chrome changes height while scrolling; preserve the compact state.
      if (window.innerWidth !== previousWidth) reset()
      else schedule()
      previousWidth = window.innerWidth
    }
    resetRef.current = reset
    const beginScroll = () => {
      scrollIntent = true
    }
    const keyboardScroll = (event: KeyboardEvent) => {
      if (
        [
          "ArrowDown",
          "ArrowUp",
          "PageDown",
          "PageUp",
          "Home",
          "End",
          " ",
        ].includes(event.key)
      ) {
        beginScroll()
      }
    }
    const observer = new MutationObserver(schedule)

    // An open viewer or allocation dialog hides the dock without polling.
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-modal", "open", "data-mobile-nav-obstruction"],
    })
    window.addEventListener("scroll", schedule, { passive: true })
    window.addEventListener("wheel", beginScroll, { passive: true })
    window.addEventListener("touchmove", beginScroll, { passive: true })
    window.addEventListener("keydown", keyboardScroll)
    window.addEventListener("resize", resize, { passive: true })
    window.addEventListener("pageshow", reset)
    document.addEventListener("focusin", schedule)
    document.addEventListener("focusout", reset)
    viewport?.addEventListener?.("resize", schedule)
    // Older Safari exposes only the legacy MediaQueryList listeners.
    if (mobile.addEventListener) mobile.addEventListener("change", reset)
    else mobile.addListener(reset)
    schedule()

    return () => {
      window.cancelAnimationFrame(frame)
      observer.disconnect()
      resetRef.current = () => {}
      window.removeEventListener("scroll", schedule)
      window.removeEventListener("wheel", beginScroll)
      window.removeEventListener("touchmove", beginScroll)
      window.removeEventListener("keydown", keyboardScroll)
      window.removeEventListener("resize", resize)
      window.removeEventListener("pageshow", reset)
      document.removeEventListener("focusin", schedule)
      document.removeEventListener("focusout", reset)
      viewport?.removeEventListener?.("resize", schedule)
      if (mobile.removeEventListener)
        mobile.removeEventListener("change", reset)
      else mobile.removeListener(reset)
    }
  }, [pathname])

  return { hidden, compact, expand }
}
