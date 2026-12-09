export const AI_FRIEND_MEMBER = Object.freeze({ id: 'ai-deukgeuni', name: '김제미', readOnly: true })

// The query returns rows in creation order. Number only the sets for each exercise/date.
export function groupAiSetsByEntry(rows, date) {
  const grouped = new Map()
  for (const row of rows) {
    const values = row.virtual_set
    if (row.workout_date !== date || !row.entry_id || !row.source_id || !values) continue
    const sets = grouped.get(row.entry_id) ?? []
    sets.push({
      id: row.source_id,
      order: sets.length + 1,
      recordingMethod: row.recording_method,
      weight: values.weight,
      reps: values.reps,
      durationSeconds: values.duration_seconds,
      durationMinutes: values.duration_minutes,
      distanceKm: values.distance_km,
    })
    grouped.set(row.entry_id, sets)
  }
  return grouped
}
