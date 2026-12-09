import { UNCLASSIFIED_CATEGORY } from './statisticsConstants.js'
import { isDateInRange } from './statisticsDates.js'

function uniqueById(values) {
  const map = new Map()
  values.filter(Boolean).forEach((value) => {
    if (value.id && !map.has(value.id)) map.set(value.id, value)
  })
  return [...map.values()]
}

function normalizeEntry(entry) {
  return {
    id: entry.id ?? entry.entry_id,
    roomId: entry.roomId ?? entry.room_id,
    date: entry.date ?? entry.workout_date,
    exerciseId: entry.exerciseId ?? entry.exercise_id,
    exerciseName: entry.exerciseName ?? entry.exercise_name ?? entry.exercise_id,
    categories: [...new Set(entry.categories ?? entry.exercise_categories ?? [])],
    recordingMethod: entry.recordingMethod ?? entry.recording_method,
  }
}

function normalizeSet(set) {
  return {
    id: set.id,
    entryId: set.entryId ?? set.entry_id,
    userId: set.userId ?? set.user_id,
    order: set.order ?? set.set_order,
    recordedOrder: set.recordedOrder ?? set.recorded_order ?? set.set_order,
    recordingMethod: set.recordingMethod ?? set.recording_method,
    weight: set.weight === null || set.weight === undefined ? undefined : Number(set.weight),
    reps: set.reps === null || set.reps === undefined ? undefined : Number(set.reps),
    durationSeconds: set.durationSeconds ?? (set.duration_seconds === undefined ? undefined : Number(set.duration_seconds)),
    durationMinutes: set.durationMinutes ?? (set.duration_minutes === undefined ? undefined : Number(set.duration_minutes)),
    distanceKm: set.distanceKm ?? (set.distance_km === undefined ? undefined : Number(set.distance_km)),
  }
}

export function normalizeStatisticsRecords({ entries = [], sets = [], rooms = [], members = [] } = {}) {
  return {
    entries: uniqueById(entries.map(normalizeEntry)),
    sets: uniqueById(sets.map(normalizeSet)),
    rooms: rooms.map((room) => ({ id: room.id, name: room.name })),
    members: members
      .filter((member) => member.status === undefined || member.status === 'active')
      .map((member) => ({ roomId: member.roomId ?? member.room_id, userId: member.userId ?? member.user_id, name: member.name ?? member.display_name })),
  }
}

function rowsFor(data, { userId, roomId, roomIds, startDate, endDate } = {}) {
  const allowedRooms = roomIds ? new Set(roomIds) : null
  const entries = data.entries.filter((entry) =>
    (!roomId || entry.roomId === roomId)
    && (!allowedRooms || allowedRooms.has(entry.roomId))
    && isDateInRange(entry.date, { startDate, endDate }),
  )
  const entryMap = new Map(entries.map((entry) => [entry.id, entry]))
  return data.sets
    .filter((set) => entryMap.has(set.entryId) && (!userId || set.userId === userId))
    .map((set) => ({ entry: entryMap.get(set.entryId), set }))
}

export function getWorkoutParticipationDates(data, options = {}) {
  return [...new Set(rowsFor(data, options).map(({ entry }) => entry.date))].sort()
}

function emptyMetrics() {
  return {
    'weight-reps': { setCount: 0, totalReps: 0, volume: 0, maxWeight: null, maxReps: 0, totalVolume: 0 },
    reps: { setCount: 0, totalReps: 0, maxReps: 0 },
    duration: { setCount: 0, totalDurationSeconds: 0, maxDurationSeconds: 0 },
    'duration-distance': { recordCount: 0, totalDurationMinutes: 0, totalDistanceKm: 0, maxDistanceKm: 0, maxDurationMinutes: 0, averageSpeedKmh: null },
  }
}

function addMetric(metrics, row) {
  const method = row.set.recordingMethod
  const metric = metrics[method]
  if (!metric) return
  if (method === 'weight-reps') {
    const volume = (row.set.weight ?? 0) * (row.set.reps ?? 0)
    metric.setCount += 1
    metric.totalReps += row.set.reps ?? 0
    metric.volume += volume
    metric.totalVolume += volume
    metric.maxWeight = Math.max(metric.maxWeight ?? 0, row.set.weight ?? 0)
    metric.maxReps = Math.max(metric.maxReps, row.set.reps ?? 0)
  } else if (method === 'reps') {
    metric.setCount += 1
    metric.totalReps += row.set.reps ?? 0
    metric.maxReps = Math.max(metric.maxReps, row.set.reps ?? 0)
  } else if (method === 'duration') {
    metric.setCount += 1
    metric.totalDurationSeconds += row.set.durationSeconds ?? 0
    metric.maxDurationSeconds = Math.max(metric.maxDurationSeconds, row.set.durationSeconds ?? 0)
  } else if (method === 'duration-distance') {
    metric.recordCount += 1
    metric.totalDurationMinutes += row.set.durationMinutes ?? 0
    metric.totalDistanceKm += row.set.distanceKm ?? 0
    metric.maxDistanceKm = Math.max(metric.maxDistanceKm, row.set.distanceKm ?? 0)
    metric.maxDurationMinutes = Math.max(metric.maxDurationMinutes, row.set.durationMinutes ?? 0)
  }
}

function calculateMetrics(rows) {
  const metrics = emptyMetrics()
  rows.forEach((row) => addMetric(metrics, row))
  const distance = metrics['duration-distance']
  distance.averageSpeedKmh = distance.totalDurationMinutes > 0
    ? distance.totalDistanceKm / (distance.totalDurationMinutes / 60)
    : null
  return metrics
}

function groupRowsByDate(rows) {
  const groups = new Map()
  rows.forEach((row) => {
    if (!groups.has(row.entry.date)) groups.set(row.entry.date, [])
    groups.get(row.entry.date).push(row)
  })
  return [...groups.entries()].sort(([first], [second]) => first.localeCompare(second))
}

function groupRowsByExercise(rows) {
  const groups = new Map()
  rows.forEach((row) => {
    const key = `${row.entry.exerciseId}::${row.set.recordingMethod}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  })
  return groups
}

export function getBodyPartDistribution(data, options = {}) {
  const rows = rowsFor(data, options)
  const byCategory = {}
  rows.forEach(({ entry }) => {
    const categories = [...new Set(entry.categories)].filter(Boolean)
    const targets = categories.length ? categories : [UNCLASSIFIED_CATEGORY]
    targets.forEach((category) => { byCategory[category] = (byCategory[category] ?? 0) + 1 / targets.length })
  })
  return { total: rows.length, byCategory }
}

export function getExercisePR(data, { userId, exerciseId, roomId } = {}) {
  const rows = rowsFor(data, { userId, roomId }).filter(({ entry }) => entry.exerciseId === exerciseId)
  if (!rows.length) return null
  const method = rows[0].set.recordingMethod
  const metric = method === 'weight-reps' ? 'weight' : method === 'reps' ? 'reps' : method === 'duration' ? 'durationSeconds' : 'distanceKm'
  const best = rows.reduce((current, row) => {
    const value = row.set[metric] ?? 0
    return !current || value > current.value || (value === current.value && row.entry.date < current.achievedDate)
      ? { value, achievedDate: row.entry.date, recordingMethod: method, metric }
      : current
  }, null)
  if (method === 'duration-distance') {
    best.maxDurationMinutes = Math.max(...rows.map(({ set }) => set.durationMinutes ?? 0))
  }
  return best
}

export function calculateStreaks(dates, today) {
  const sorted = [...new Set(dates)].sort()
  if (!sorted.length) return { current: 0, longest: 0 }
  const anchor = today ?? sorted.at(-1)
  let longest = 1
  let run = 1
  for (let index = 1; index < sorted.length; index += 1) {
    if (sorted[index] === addOneDay(sorted[index - 1])) run += 1
    else run = 1
    longest = Math.max(longest, run)
  }
  const currentDate = anchor
  const yesterday = addOneDay(anchor, -1)
  if (sorted.at(-1) !== currentDate && sorted.at(-1) !== yesterday) return { current: 0, longest }
  let current = 1
  for (let index = sorted.length - 1; index > 0; index -= 1) {
    if (sorted[index] === addOneDay(sorted[index - 1])) current += 1
    else break
  }
  return { current, longest }
}

function addOneDay(date, amount = 1) {
  const [year, month, day] = date.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1, day + amount))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}-${String(next.getUTCDate()).padStart(2, '0')}`
}

function getTrend(rows) {
  return groupRowsByDate(rows).map(([date, dateRows]) => ({ date, setCount: dateRows.length, metrics: calculateMetrics(dateRows) }))
}

function getDailyDetails(rows, rooms) {
  const roomNames = new Map(rooms.map((room) => [room.id, room.name]))
  return groupRowsByDate(rows).map(([date, dateRows]) => {
    const roomGroups = new Map()
    dateRows.forEach(({ entry }) => {
      if (!roomGroups.has(entry.roomId)) roomGroups.set(entry.roomId, [])
      roomGroups.get(entry.roomId).push(entry)
    })
    return {
      date,
      setCount: dateRows.length,
      metrics: calculateMetrics(dateRows),
      rooms: [...roomGroups.entries()].map(([roomId, entries]) => ({
        roomId,
        roomName: roomNames.get(roomId) ?? '운동방',
        exercises: [...new Set(entries.map((entry) => entry.exerciseName))],
        setCount: dateRows.filter(({ entry }) => entry.roomId === roomId).length,
      })),
    }
  })
}

function getProgressWithPR(rows) {
  return [...groupRowsByExercise(rows).entries()].map(([key, exerciseRows]) => {
    const first = exerciseRows[0].entry
    const scoped = { entries: [...new Map(exerciseRows.map(({ entry }) => [entry.id, entry])).values()], sets: exerciseRows.map(({ set }) => set) }
    return { key, exerciseId: first.exerciseId, exerciseName: first.exerciseName, recordingMethod: first.recordingMethod, trend: getTrend(exerciseRows), pr: getExercisePR(scoped, { userId: exerciseRows[0].set.userId, exerciseId: first.exerciseId }) }
  })
}

export function getPersonalStatistics(data, options = {}) {
  const rows = rowsFor(data, options)
  const dates = getWorkoutParticipationDates(data, options)
  const scopedRooms = data.rooms.filter((room) => !options.roomId || room.id === options.roomId)
  const roomIds = scopedRooms.map((room) => room.id)
  const roomStats = roomIds.map((roomId) => {
    const roomRows = rows.filter(({ entry }) => entry.roomId === roomId)
    return { roomId, roomName: scopedRooms.find((room) => room.id === roomId)?.name ?? '', workoutDays: new Set(roomRows.map(({ entry }) => entry.date)).size, setCount: roomRows.length, metrics: calculateMetrics(roomRows) }
  })
  return {
    summary: { workoutDays: dates.length, setCount: rows.length, metrics: calculateMetrics(rows) },
    calendarDates: dates,
    dailyDetails: getDailyDetails(rows, data.rooms),
    setTrend: getTrend(rows),
    bodyPartDistribution: getBodyPartDistribution(data, options),
    exerciseProgress: getProgressWithPR(rows),
    prs: getProgressWithPR(rows).map((item) => item.pr ? { ...item.pr, exerciseName: item.exerciseName } : null).filter(Boolean),
    streaks: calculateStreaks(dates, options.today ?? options.endDate ?? dates.at(-1)),
    roomStats,
  }
}

export function getGroupStatistics(data, options = {}) {
  const rows = rowsFor(data, options)
  const members = data.members.filter((member) => member.roomId === options.roomId)
  const byDate = new Map()
  rows.forEach(({ entry, set }) => {
    if (!byDate.has(entry.date)) byDate.set(entry.date, new Set())
    byDate.get(entry.date).add(set.userId)
  })
  const memberStats = members.map((member) => {
    const memberRows = rows.filter(({ set }) => set.userId === member.userId)
    return { ...member, setCount: memberRows.length, workoutDays: new Set(memberRows.map(({ entry }) => entry.date)).size, metrics: calculateMetrics(memberRows) }
  })
  const roomNames = new Map(data.rooms.map((room) => [room.id, room.name]))
  const dailyDetails = [...byDate.entries()].sort(([first], [second]) => first.localeCompare(second)).map(([date, userIds]) => ({
    date,
    memberCount: userIds.size,
    members: members.map((member) => {
      const memberRows = rows.filter(({ entry, set }) => entry.date === date && set.userId === member.userId)
      return {
        userId: member.userId,
        name: member.name,
        setCount: memberRows.length,
        rooms: [...new Set(memberRows.map(({ entry }) => roomNames.get(entry.roomId) ?? '운동방'))],
        exercises: [...new Set(memberRows.map(({ entry }) => entry.exerciseName))],
        metrics: calculateMetrics(memberRows),
      }
    }),
  }))
  return {
    summary: { groupWorkoutDays: byDate.size, togetherDays: [...byDate.values()].filter((userIds) => userIds.size >= 2).length, setCount: rows.length },
    calendar: [...byDate.entries()].sort(([first], [second]) => first.localeCompare(second)).map(([date, userIds]) => ({ date, userIds: [...userIds].sort(), memberCount: userIds.size })),
    dailyDetails,
    members: memberStats,
    exerciseProgress: getGroupExerciseProgress(rows, members),
  }
}

function getGroupExerciseProgress(rows, members) {
  const exercises = new Map()
  rows.forEach((row) => {
    const exerciseKey = `${row.entry.exerciseId}::${row.set.recordingMethod}`
    if (!exercises.has(exerciseKey)) exercises.set(exerciseKey, [])
    exercises.get(exerciseKey).push(row)
  })
  return [...exercises.entries()].map(([key, exerciseRows]) => {
    const first = exerciseRows[0].entry
    const memberGroups = new Map()
    exerciseRows.forEach((row) => {
      if (!memberGroups.has(row.set.userId)) memberGroups.set(row.set.userId, [])
      memberGroups.get(row.set.userId).push(row)
    })
    const memberResults = members.map((member) => {
      const memberRows = memberGroups.get(member.userId) ?? []
      const scoped = { entries: [...new Map(memberRows.map(({ entry }) => [entry.id, entry])).values()], sets: memberRows.map(({ set }) => set) }
      return { userId: member.userId, name: member.name, trend: getTrend(memberRows), pr: getExercisePR(scoped, { userId: member.userId, exerciseId: first.exerciseId }) }
    })
    return { key, exerciseId: first.exerciseId, exerciseName: first.exerciseName, recordingMethod: first.recordingMethod, members: memberResults }
  })
}

export { rowsFor }
