// One active read per scope. Invalidations wait for a read started after them.
export function createReadSync(scope = '') {
  let active = false
  let generation = 0
  let flight = null
  let trailing = null
  return {
    scope,
    activate() { active = true },
    isActive() { return active },
    dispose() { active = false; generation += 1; trailing = null; flight = null },
    load(read, invalidate = false) {
      if (!active) return Promise.resolve({ error: null, stale: true })
      if (flight) {
        if (!invalidate) return flight
        if (!trailing) {
          const pending = flight
          trailing = pending.then(() => {
            if (trailing !== queued) return { error: null, stale: true }
            trailing = null
            return this.load(read)
          })
          const queued = trailing
        }
        return trailing
      }
      const token = generation
      const isCurrent = () => active && token === generation
      // Invoke immediately so callers can rely on a read already being in flight.
      const result = read(isCurrent)
      const pending = Promise.resolve(result).then(
        (value) => isCurrent() ? value : { error: null, stale: true },
        (error) => ({ error: isCurrent() ? error : null, stale: !isCurrent() }),
      ).finally(() => { if (flight === pending) flight = null })
      flight = pending
      return pending
    },
  }
}

// DELETE payloads can contain only a primary key. Never invalidate an unrelated
// scope just because the server could not apply its non-PK subscription filter.
export function subscribeScopedChanges(client, name, specs, invalidate, delay = 80) {
  let active = true
  let timer
  const schedule = () => {
    if (!active) return
    clearTimeout(timer)
    timer = setTimeout(() => { if (active) invalidate() }, delay)
  }
  let channel = client.channel(name)
  for (const { table, column, ids, knownIds = [] } of specs) {
    if (!ids.length) continue
    const allowed = new Set(ids)
    const known = new Set(knownIds)
    const handle = (payload) => {
      const rows = [payload.new, payload.old].filter(Boolean)
      if (rows.some((row) => allowed.has(row[column]) || known.has(row.id))) schedule()
    }
    // Supabase limits an IN filter to 100 values. Sets have no room_id.
    for (let offset = 0; offset < ids.length; offset += 100) {
      const filter = `${column}=in.(${ids.slice(offset, offset + 100).join(',')})`
      for (const event of ['INSERT', 'UPDATE']) {
        channel = channel.on('postgres_changes', { event, schema: 'public', table, filter }, handle)
      }
    }
    channel = channel.on('postgres_changes', { event: 'DELETE', schema: 'public', table }, handle)
  }
  channel.subscribe((status) => { if (status === 'SUBSCRIBED') schedule() })
  return () => {
    active = false
    clearTimeout(timer)
    void client.removeChannel(channel)
  }
}
