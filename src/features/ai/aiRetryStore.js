const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const keyFor = ({ userId, roomId, kind }) => `deukgeuni:ai-retry:${userId}:${roomId}:${kind}`

export function readFailedAiEvent(storage, scope) {
  try {
    const value = storage?.getItem(keyFor(scope))
    return uuid.test(value ?? '') ? value : null
  } catch { return null }
}

export function saveFailedAiEvent(storage, scope, eventId) {
  if (!uuid.test(eventId ?? '')) return false
  try { storage?.setItem(keyFor(scope), eventId); return Boolean(storage) } catch { return false }
}

export function clearFailedAiEvent(storage, scope, eventId) {
  try {
    if (storage?.getItem(keyFor(scope)) !== eventId) return false
    storage.removeItem(keyFor(scope))
    return true
  } catch { return false }
}
