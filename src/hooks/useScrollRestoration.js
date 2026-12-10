import { useEffect, useRef } from 'react'
import { readStoredState, writeStoredState } from './refreshState.js'

export function useScrollRestoration(key, ready = true) {
  const restored = useRef(null)
  useEffect(() => {
    if (!ready || restored.current === key) return undefined
    let storage = null
    try { storage = window.sessionStorage } catch { /* Browser storage may be disabled. */ }
    const target = readStoredState(storage, `deukgeuni:scroll:${key}`, 0)
    const top = Number.isFinite(target) && target >= 0 ? target : 0
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top, behavior: 'instant' })
      restored.current = key
    })
    return () => cancelAnimationFrame(frame)
  }, [key, ready])
  useEffect(() => {
    let timer = null
    const save = () => {
      if (restored.current !== key) return
      try { writeStoredState(window.sessionStorage, `deukgeuni:scroll:${key}`, window.scrollY) } catch { /* Best effort only. */ }
    }
    const schedule = () => { clearTimeout(timer); timer = setTimeout(save, 100) }
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('pagehide', save)
    }
  }, [key])
}
