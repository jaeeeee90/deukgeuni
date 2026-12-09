export const AI_FRIEND_MEMBER = Object.freeze({ id: 'ai-deukgeuni', name: '김제미', readOnly: true })

export function getWorkoutDisplayMembers(members, aiJoined) {
  return (aiJoined ? [...members, AI_FRIEND_MEMBER] : [...members]).sort((a, b) => a.name.localeCompare(b.name, 'ko'))
}

export function getSavedSetEventId(room, userId, ai, result) {
  if (!ai.enabled || room.source !== 'remote' || result?.error
    || !room.members.some((member) => member.id === userId && member.status === 'active')) return null
  const id = (Array.isArray(result?.data) ? result.data[0] : result?.data)?.id
  return typeof id === 'string' && id ? id : null
}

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
