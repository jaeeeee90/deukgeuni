import { DEFAULT_PAGE_SIZE } from './statisticsConstants.js'
import { normalizeStatisticsRecords } from './statisticsSelectors.js'

const roomFields = 'id,name,created_at,updated_at,deleted_at,room_members(room_id,user_id,display_name,role,status)'
const entryFields = 'id,room_id,workout_date,exercise_id,exercise_name,exercise_categories,recording_method,created_by'
const setFields = 'id,entry_id,user_id,set_order,recorded_order,recording_method,weight,reps,duration_seconds,duration_minutes,distance_km'

async function fetchPages(createQuery, pageSize) {
  const rows = []
  for (let page = 0; ; page += 1) {
    const from = page * pageSize
    const { data, error } = await createQuery().range(from, from + pageSize - 1)
    if (error) throw error
    const pageRows = Array.isArray(data) ? data : []
    rows.push(...pageRows)
    if (pageRows.length < pageSize) return rows
  }
}

function unique(values, key) {
  const map = new Map()
  values.forEach((value) => {
    const id = value?.[key]
    if (id && !map.has(id)) map.set(id, value)
  })
  return [...map.values()]
}

export async function fetchStatisticsData({ supabase, userId, roomId = null, startDate = null, endDate = null, scope = 'personal', pageSize = DEFAULT_PAGE_SIZE }) {
  if (!supabase || !userId) throw new Error('로그인 상태를 확인해 주세요.')
  const { data: rooms, error: roomError } = await supabase
    .from('rooms')
    .select(roomFields)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
  if (roomError) throw roomError

  const allAccessibleRooms = rooms ?? []
  const accessibleRooms = allAccessibleRooms.filter((room) => !roomId || room.id === roomId)
  const roomIds = accessibleRooms.map((room) => room.id)
  if (!roomIds.length) return normalizeStatisticsRecords({ rooms: allAccessibleRooms, entries: [], sets: [], members: [] })

  const members = accessibleRooms.flatMap((room) => (room.room_members ?? []).filter((member) => member.status === 'active'))
  const createEntryQuery = () => {
    let query = supabase.from('workout_entries').select(entryFields).in('room_id', roomIds).order('workout_date', { ascending: true }).order('id', { ascending: true })
    if (startDate) query = query.gte('workout_date', startDate)
    if (endDate) query = query.lte('workout_date', endDate)
    return query
  }
  const entries = await fetchPages(createEntryQuery, pageSize)
  const entryIds = unique(entries, 'id').map((entry) => entry.id)
  const sets = []
  for (let index = 0; index < entryIds.length; index += 100) {
    const entryChunk = entryIds.slice(index, index + 100)
    const createSetQuery = () => {
      let query = supabase.from('workout_sets').select(setFields).in('entry_id', entryChunk).order('id', { ascending: true })
      if (scope === 'personal') query = query.eq('user_id', userId)
      return query
    }
    sets.push(...await fetchPages(createSetQuery, pageSize))
  }

  return normalizeStatisticsRecords({ rooms: allAccessibleRooms, members, entries, sets })
}

export { fetchPages }
