import { useCallback, useRef, useState } from 'react'
import { readStoredState, writeStoredState } from './refreshState.js'

function storage() {
  try { return window.sessionStorage } catch { return null }
}

// Callers scope keys by authenticated user and room. Never store credentials here.
export function useSessionState(key, initialValue) {
  const [value, setValue] = useState(() => readStoredState(storage(), key, typeof initialValue === 'function' ? initialValue() : initialValue))
  const current = useRef(value)
  const update = useCallback((next) => {
    const result = typeof next === 'function' ? next(current.current) : next
    current.current = result
    writeStoredState(storage(), key, result)
    setValue(result)
  }, [key])
  return [value, update]
}
