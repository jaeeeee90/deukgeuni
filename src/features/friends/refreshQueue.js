// A scope owns one read and at most one trailing invalidation at a time.
export function createRefreshQueue(read) {
  let active = null
  let queued = false
  let disposed = false
  let generation = 0
  return {
    isCurrent: () => !disposed,
    activate() { disposed = false },
    dispose() { disposed = true; generation += 1; queued = false; active = null },
    run({ invalidate = false } = {}) {
      if (disposed) return Promise.resolve({ stale: true, error: null })
      if (active) {
        queued ||= invalidate
        return active
      }
      const lifetime = generation
      const isCurrent = () => !disposed && lifetime === generation
      const promise = (async () => {
        let result
        do {
          queued = false
          result = await read(isCurrent)
        } while (isCurrent() && queued)
        return isCurrent() ? result : { stale: true, error: null }
      })().finally(() => { if (active === promise) active = null })
      active = promise
      return promise
    },
  }
}
