import { useCallback, useEffect, useRef, useState } from 'react'
import { createRefreshTask, shouldTriggerPull } from './refreshState.js'

function scrollContainer(target) {
  for (let node = target; node && node !== document.body; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY) && node.scrollHeight > node.clientHeight) return node
  }
  return document.scrollingElement
}

export function useScreenRefresh(operation, { disabled = false } = {}) {
  const latest = useRef(operation)
  const mounted = useRef(false)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [task] = useState(() => createRefreshTask())
  useEffect(() => { latest.current = operation }, [operation])
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const refresh = useCallback(async () => {
    if (disabled) return { error: null }
    setRefreshing(true)
    setError('')
    const result = await task.run(() => latest.current())
    if (mounted.current) {
      setRefreshing(false)
      setError(result?.error || '')
    }
    return result
  }, [disabled, task])

  useEffect(() => {
    if (disabled) return undefined
    let gesture = null
    let timer = null
    const schedule = () => {
      if (document.visibilityState === 'hidden') return
      clearTimeout(timer)
      timer = setTimeout(() => { void refresh() }, 180)
    }
    const start = (event) => {
      if (event.touches.length !== 1 || event.target.closest?.('input,textarea,select,button,[role="dialog"],[role="alertdialog"]')) return
      const touch = event.touches[0]
      const container = scrollContainer(event.target)
      gesture = { x: touch.clientX, y: touch.clientY, atTop: (container?.scrollTop ?? 0) <= 0 && window.scrollY <= 0, dx: 0, dy: 0 }
    }
    const move = (event) => {
      if (!gesture || event.touches.length !== 1) { gesture = null; return }
      gesture.dx = event.touches[0].clientX - gesture.x
      gesture.dy = event.touches[0].clientY - gesture.y
      if (gesture.atTop && gesture.dy > 12 && gesture.dy > Math.abs(gesture.dx) * 1.5 && event.cancelable) event.preventDefault()
    }
    const end = () => {
      if (gesture && shouldTriggerPull(gesture)) void refresh()
      gesture = null
    }
    const cancel = () => { gesture = null }
    document.documentElement.classList.add('has-screen-refresh')
    window.addEventListener('focus', schedule)
    window.addEventListener('online', schedule)
    document.addEventListener('visibilitychange', schedule)
    document.addEventListener('touchstart', start, { passive: true })
    document.addEventListener('touchmove', move, { passive: false })
    document.addEventListener('touchend', end)
    document.addEventListener('touchcancel', cancel)
    return () => {
      clearTimeout(timer)
      document.documentElement.classList.remove('has-screen-refresh')
      window.removeEventListener('focus', schedule)
      window.removeEventListener('online', schedule)
      document.removeEventListener('visibilitychange', schedule)
      document.removeEventListener('touchstart', start)
      document.removeEventListener('touchmove', move)
      document.removeEventListener('touchend', end)
      document.removeEventListener('touchcancel', cancel)
    }
  }, [disabled, refresh])
  return { refresh, refreshing, error }
}
