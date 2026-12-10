export function readStoredState(storage, key, fallback) {
  try {
    const value = storage?.getItem(key)
    return value == null ? fallback : JSON.parse(value)
  } catch {
    return fallback
  }
}

export function writeStoredState(storage, key, value) {
  try {
    if (!storage) return false
    storage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function normalizeNavigation(value) {
  const screen = ['home', 'friends', 'create', 'stats', 'settings'].includes(value?.screen) ? value.screen : 'home'
  const roomId = typeof value?.roomId === 'string' && value.roomId.length < 160 ? value.roomId : null
  return { screen, roomId, chat: Boolean(roomId && value?.chat) }
}

export function shouldTriggerPull({ dx, dy, atTop }) {
  return atTop && dy >= 80 && dy > Math.abs(dx) * 1.5
}

// A UI refresh never remounts its screen. Concurrent gestures/buttons share one result.
export function createRefreshTask(operation) {
  let pending = null
  return {
    run(nextOperation = operation) {
      if (pending) return pending
      pending = Promise.resolve().then(nextOperation)
        .then((result) => result ?? { error: null })
        .catch((error) => ({ error: error?.message || '새로고침하지 못했어요. 다시 시도해 주세요.' }))
        .finally(() => { pending = null })
      return pending
    },
  }
}
