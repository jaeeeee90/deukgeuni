import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { mapDeletionError } from '../deletion/deletionPolicy.js'
import { getFirstRpcRow } from '../invitations/invitationData.js'
import { applyVirtualFriendStatus, normalizeRemoteRooms } from './remoteRoomData.js'
import { createReadSync, subscribeScopedChanges } from './readSync.js'
import { getLocalDateKey } from '../workouts/workoutData.js'

const roomSelect = 'id,name,description,symbol,color,creator_id,created_at,updated_at,deleted_at,room_members(user_id,display_name,role,status)'

function mapRoomError(error) {
  const message = String(error?.message ?? '').toLowerCase()
  if (message.includes('room_delete_not_allowed') || message.includes('room_not_found')) return mapDeletionError(error)
  if (message.includes('invalid_room_name')) return '운동방 이름은 공백 없이 1~30자로 입력해 주세요.'
  if (message.includes('invalid_room_description')) return '운동방 설명은 100자 이하로 입력해 주세요.'
  if (message.includes('invalid_room_icon')) return '운동방 아이콘을 다시 선택해 주세요.'
  if (message.includes('missing_profile')) return '프로필을 찾지 못했어요. 다시 로그인해 주세요.'
  if (message.includes('invitation_creation_not_allowed')) return '운동방장만 초대 링크를 만들 수 있어요.'
  if (message.includes('not_authenticated') || error?.code === '42501') return '로그인 상태를 확인한 뒤 다시 시도해 주세요.'
  if (error?.code === '23514') return '운동방 정보를 확인해 주세요.'
  return '운동방 정보를 불러오거나 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
}

export function useRemoteRoomStore(user) {
  const userId = user?.id ?? null
  const [state, setState] = useState(() => ({ scope: userId, rooms: [], loaded: false, loading: Boolean(userId), saving: false, error: null }))
  const requestInFlight = useRef(null)
  const sync = useMemo(() => createReadSync(userId), [userId])
  const [entryIds, setEntryIds] = useState([])

  const loadRooms = useCallback(async (options = {}) => {
    if (!supabase || !userId) {
      if (sync.isActive()) setState({ scope: userId, rooms: [], loaded: true, loading: false, saving: false, error: null })
      return { rooms: [], error: null }
    }
    return sync.load(async (isCurrent) => {
      setState((current) => current.scope === userId ? { ...current, loading: true, error: null } : { scope: userId, rooms: [], loaded: false, loading: true, saving: false, error: null })
      try {
        const { data, error } = await supabase.from('rooms').select(roomSelect)
          .is('deleted_at', null).order('created_at', { ascending: false })
        if (error) throw error
        if (!isCurrent()) return { error: null, stale: true }
        const rooms = normalizeRemoteRooms(data)
        let displayRooms = rooms
        let entries = []
        if (rooms.length) {
          const ids = rooms.map((room) => room.id)
          const [aiResult, entryResult] = await Promise.all([
            supabase.from('room_ai_friends').select('room_id,enabled_since').in('room_id', ids),
            supabase.from('workout_entries').select('id,room_id,exercise_name').in('room_id', ids).eq('workout_date', getLocalDateKey()),
          ])
          if (aiResult.error) throw aiResult.error
          if (entryResult.error) throw entryResult.error
          entries = entryResult.data ?? []
          displayRooms = applyVirtualFriendStatus(rooms, aiResult.data).map((room) => ({
            ...room, exercises: [...new Set(entries.filter((entry) => entry.room_id === room.id).map((entry) => entry.exercise_name))],
          }))
        }
        if (!isCurrent()) return { error: null, stale: true }
        setEntryIds(entries.map((entry) => entry.id))
        setState((current) => ({ ...current, rooms: displayRooms, loaded: true, loading: false, error: null }))
        return { rooms: displayRooms, error: null }
      } catch (error) {
        if (!isCurrent()) return { error: null, stale: true }
        const message = mapRoomError(error)
        setState((current) => ({ ...current, loaded: true, loading: false, error: message }))
        return { error: message }
      }
    }, options?.force === true)
  }, [sync, userId])

  useLayoutEffect(() => {
    sync.activate()
    const timeoutId = setTimeout(() => { void loadRooms() }, 0)
    return () => { clearTimeout(timeoutId); sync.dispose() }
  }, [loadRooms, sync])

  const roomIdsKey = JSON.stringify(state.scope === userId ? state.rooms.map((room) => room.id).sort() : [])
  const entryIdsKey = JSON.stringify(state.scope === userId ? entryIds.slice().sort() : [])
  useEffect(() => {
    if (!supabase || !userId) return undefined
    const ids = JSON.parse(roomIdsKey)
    return subscribeScopedChanges(supabase, `rooms-list-${userId}`, [
      { table: 'room_members', column: 'user_id', ids: [userId] },
      { table: 'room_members', column: 'room_id', ids },
      { table: 'rooms', column: 'id', ids },
      { table: 'room_ai_friends', column: 'room_id', ids },
      { table: 'workout_entries', column: 'room_id', ids, knownIds: JSON.parse(entryIdsKey) },
    ], () => { void loadRooms({ force: true }) })
  }, [entryIdsKey, loadRooms, roomIdsKey, userId])

  const runMutation = useCallback(async (operation) => {
    if (!supabase || !userId) return { error: '로그인 상태를 확인한 뒤 다시 시도해 주세요.' }
    if (requestInFlight.current?.scope === userId) return { error: '처리 중이에요. 잠시만 기다려 주세요.' }

    const mutation = { scope: userId }
    requestInFlight.current = mutation
    setState((current) => ({ ...current, saving: true, error: null }))
    try {
      const result = await operation()
      if (!sync.isActive()) return { error: null, stale: true }
      if (result.error) {
        const message = mapRoomError(result.error)
        setState((current) => ({ ...current, saving: false, error: message }))
        return { error: message }
      }
      const refreshed = await loadRooms({ force: true })
      if (!sync.isActive()) return { error: null, stale: true }
      if (refreshed.error) {
        setState((current) => ({ ...current, saving: false, error: refreshed.error }))
        return { data: result.data ?? null, error: refreshed.error }
      }
      setState((current) => ({ ...current, saving: false, error: null }))
      return { data: result.data ?? null, error: null }
    } catch (error) {
      if (!sync.isActive()) return { error: null, stale: true }
      const message = mapRoomError(error)
      setState((current) => ({ ...current, saving: false, error: message }))
      return { error: message }
    } finally {
      if (requestInFlight.current === mutation) requestInFlight.current = null
    }
  }, [loadRooms, sync, userId])

  const createRoom = useCallback((input) => runMutation(async () => {
    const { data, error } = await supabase.rpc('create_room_with_owner', {
      p_name: input.name,
      p_description: input.description,
      p_symbol: input.symbol,
      p_color: input.color,
    })
    return { data, error }
  }), [runMutation])

  const updateRoom = useCallback((roomId, input) => runMutation(async () => {
    const { data, error } = await supabase
      .from('rooms')
      .update({
        name: input.name.trim(),
        description: input.description.trim(),
        symbol: input.symbol,
        color: input.color,
      })
      .eq('id', roomId)
      .select(roomSelect)
      .single()
    return { data, error }
  }), [runMutation])

  const deleteRoom = useCallback((roomId) => runMutation(async () => {
    const { data, error } = await supabase.rpc('delete_room_permanently', { p_room_id: roomId })
    return { data, error }
  }), [runMutation])

  const createInvitation = useCallback(async (roomId) => {
    if (!supabase || !userId) return { data: null, error: '로그인 상태를 확인한 뒤 다시 시도해 주세요.' }
    try {
      const { data, error } = await supabase.rpc('create_room_invitation', { p_room_id: roomId })
      if (error) return { data: null, error: mapRoomError(error) }
      const invitation = getFirstRpcRow(data)
      if (!invitation?.token) return { data: null, error: '초대 링크를 만들지 못했어요. 다시 시도해 주세요.' }
      return { data: invitation, error: null }
    } catch (error) {
      return { data: null, error: mapRoomError(error) }
    }
  }, [userId])

  return {
    actions: { createInvitation, createRoom, deleteRoom, loadRooms, updateRoom },
    error: state.scope === userId ? state.error : null,
    loaded: state.scope === userId && state.loaded,
    loading: state.scope === userId ? state.loading : Boolean(userId),
    rooms: state.scope === userId ? state.rooms : [],
    saving: state.scope === userId && state.saving,
  }
}
