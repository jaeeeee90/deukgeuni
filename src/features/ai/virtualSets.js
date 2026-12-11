export function virtualSetsByEntry(events, roomId, date) {
  const result = new Map()
  for (const event of events ?? []) {
    if (event.kind !== 'set' || !event.virtual_set || event.room_id !== roomId || event.workout_date !== date || !event.entry_id) continue
    const sets = result.get(event.entry_id) ?? []
    const record = event.virtual_set
    sets.push({
      id: `virtual-${event.source_id}`, entryId: event.entry_id, userId: 'ai-deukgeuni', order: sets.length + 1, recordingMethod: event.recording_method,
      ...(record.weight == null ? {} : { weight: Number(record.weight) }),
      ...(record.reps == null ? {} : { reps: Number(record.reps) }),
      ...(record.duration_seconds == null ? {} : { durationSeconds: Number(record.duration_seconds) }),
      ...(record.duration_minutes == null ? {} : { durationMinutes: Number(record.duration_minutes) }),
      ...(record.distance_km == null ? {} : { distanceKm: Number(record.distance_km) }),
    })
    result.set(event.entry_id, sets)
  }
  return result
}
