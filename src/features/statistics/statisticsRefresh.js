import { createRefreshQueue } from '../friends/refreshQueue.js'

export const statisticsRefreshError = '통계 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'

export function restoreStatisticsBaseDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : new Date(value)
}

export function statisticsLoadFailure(current, error) {
  return { ...current, loading: false, error }
}

export function createStatisticsRefresh({ cache, key, fetch, onStart, onSuccess, onError }) {
  let forceNext = false
  const queue = createRefreshQueue(async (isCurrent) => {
    const force = forceNext
    forceNext = false
    if (!force && cache.has(key)) {
      const cached = cache.get(key)
      onSuccess(cached)
      return { ...cached, error: null }
    }
    onStart()
    try {
      const snapshot = await fetch()
      if (!isCurrent()) return { stale: true, error: null }
      cache.set(key, snapshot)
      onSuccess(snapshot)
      return { ...snapshot, error: null }
    } catch (error) {
      if (!isCurrent()) return { stale: true, error: null }
      onError(error)
      return { data: null, error: statisticsRefreshError, cause: error }
    }
  })
  return {
    activate: queue.activate,
    dispose: queue.dispose,
    load({ force = false } = {}) {
      if (force) {
        cache.clear()
        forceNext = true
      }
      return queue.run({ invalidate: force })
    },
  }
}
