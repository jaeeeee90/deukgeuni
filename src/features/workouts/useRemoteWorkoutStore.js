import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { mapDeletionError } from '../deletion/deletionPolicy.js'
import {
  addCustomExercise as addCustomExerciseState,
  createInitialWorkoutState,
} from './workoutData.js'
import { normalizeRemoteWorkoutData } from './remoteWorkoutData.js'
import { createReadSync, subscribeScopedChanges } from '../rooms/readSync.js'

const entrySelect = 'id,room_id,workout_date,exercise_id,exercise_name,exercise_categories,recording_method,created_by,workout_sets(id,user_id,set_order,recorded_order,recording_method,weight,reps,duration_seconds,duration_minutes,distance_km,created_at)'

function mapWorkoutError(error) {
  const message = String(error?.message ?? '').toLowerCase()
  if (message.includes('workout_entry_') || message.includes('workout_set_')) return mapDeletionError(error)
  if (message.includes('duplicate') || error?.code === '23505') return '이 날짜에 이미 추가한 운동 종목이에요.'
  if (message.includes('not_room_member') || error?.code === '42501') return '이 운동방의 회원만 기록을 변경할 수 있어요.'
  if (message.includes('recording_method_mismatch')) return '운동 기록 방식이 맞지 않아요.'
  if (message.includes('invalid_set_values')) return '운동 기록 값을 확인해 주세요.'
  if (message.includes('missing_workout_entry')) return '운동 종목을 찾지 못했어요.'
  return '운동 기록을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'
}

function setPayload(method, input) {
  if (method === 'reps') return { p_reps: Number(input.reps) }
  if (method === 'duration') {
    const duration = Number(input.duration)
    return { p_duration_seconds: input.durationUnit === 'minutes' ? duration * 60 : duration }
  }
  if (method === 'duration-distance') {
    return { p_duration_minutes: Number(input.durationMinutes), p_distance_km: Number(input.distanceKm) }
  }
  return { p_weight: Number(input.weight), p_reps: Number(input.reps) }
}

function updatePayload(method, input) {
  if (method === 'reps') return { reps: Number(input.reps) }
  if (method === 'duration') {
    const duration = Number(input.duration)
    return { duration_seconds: input.durationUnit === 'minutes' ? duration * 60 : duration }
  }
  if (method === 'duration-distance') return { duration_minutes: Number(input.durationMinutes), distance_km: Number(input.distanceKm) }
  return { weight: Number(input.weight), reps: Number(input.reps) }
}

export function useRemoteWorkoutStore(roomId, userId) {
  const scope = `${userId ?? ''}:${roomId ?? ''}`
  const [state, setState] = useState(createInitialWorkoutState)
  const [status, setStatus] = useState(() => ({ scope, loading: Boolean(roomId && userId), loaded: false, saving: false, error: null }))
  const stateRef = useRef(state)
  const requestInFlight = useRef(null)
  const sync = useMemo(() => createReadSync(scope), [scope])
  const [readScope, setReadScope] = useState(scope)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  const loadRoomData = useCallback(async (options = {}) => {
    if (!supabase || !roomId || !userId) {
      const empty = createInitialWorkoutState()
      if (sync.isActive()) {
        stateRef.current = empty
        setState(empty)
        setReadScope(scope)
        setStatus({ scope, loading: false, loaded: true, saving: false, error: null })
      }
      return { error: null }
    }

    return sync.load(async (isCurrent) => {
      setStatus((current) => current.scope === scope ? { ...current, loading: true, error: null } : { scope, loading: true, loaded: false, saving: false, error: null })
      try {
        const [entriesResult, attendanceResult] = await Promise.all([
          supabase.from('workout_entries').select(entrySelect).eq('room_id', roomId).order('workout_date', { ascending: false }),
          supabase.from('workout_attendance').select('room_id,user_id,attendance_date,status').eq('room_id', roomId),
        ])
        if (!isCurrent()) return { error: null, stale: true }
        if (entriesResult.error) throw entriesResult.error
        if (attendanceResult.error) throw attendanceResult.error
        const nextState = normalizeRemoteWorkoutData({ entries: entriesResult.data, attendance: attendanceResult.data })
        stateRef.current = nextState
        setReadScope(scope)
        setState(nextState)
        setStatus((current) => ({ ...current, loaded: true, loading: false, error: null }))
        return { error: null }
      } catch (loadError) {
        if (!isCurrent()) return { error: null, stale: true }
        const message = mapWorkoutError(loadError)
        setStatus((current) => ({ ...current, loaded: true, loading: false, error: message }))
        return { error: message }
      }
    }, options.force !== false)
  }, [roomId, scope, sync, userId])

  useLayoutEffect(() => {
    sync.activate()
    const timeoutId = setTimeout(() => { void loadRoomData({ force: false }) }, 0)
    return () => {
      clearTimeout(timeoutId)
      sync.dispose()
    }
  }, [loadRoomData, sync])

  const entryIdsKey = JSON.stringify(readScope === scope ? state.exercises.map((entry) => entry.id).sort() : [])
  const setIdsKey = JSON.stringify(readScope === scope ? state.sets.map((set) => set.id).sort() : [])
  useEffect(() => {
    if (!supabase || !roomId || !userId) return undefined
    return subscribeScopedChanges(supabase, `workouts-${userId}-${roomId}`, [
      { table: 'workout_entries', column: 'room_id', ids: [roomId], knownIds: JSON.parse(entryIdsKey) },
      { table: 'workout_attendance', column: 'room_id', ids: [roomId] },
      { table: 'room_members', column: 'room_id', ids: [roomId] },
      { table: 'room_ai_friends', column: 'room_id', ids: [roomId] },
      { table: 'workout_sets', column: 'entry_id', ids: JSON.parse(entryIdsKey), knownIds: JSON.parse(setIdsKey) },
    ], () => { void loadRoomData() })
  }, [entryIdsKey, loadRoomData, roomId, setIdsKey, userId])

  const refresh = useCallback(async () => {
    const result = await loadRoomData()
    if (result.error) throw new Error(result.error)
  }, [loadRoomData])

  const runMutation = useCallback(async (operation) => {
    if (!supabase || !roomId || !userId) return { error: '로그인 상태와 운동방을 확인해 주세요.' }
    if (requestInFlight.current?.scope === scope) return { error: '처리 중이에요. 잠시만 기다려 주세요.' }
    const mutation = { scope }
    requestInFlight.current = mutation
    setStatus((current) => ({ ...current, scope, saving: true, error: null }))
    try {
      const result = await operation()
      if (!sync.isActive()) return { error: null, stale: true }
      if (result.error) {
        const message = mapWorkoutError(result.error)
        setStatus((current) => ({ ...current, error: message }))
        return { error: message }
      }
      await refresh()
      if (!sync.isActive()) return { error: null, stale: true }
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('deukgeuni:refresh'))
      return { data: result.data ?? null, error: null }
    } catch (mutationError) {
      if (!sync.isActive()) return { error: null, stale: true }
      const message = mapWorkoutError(mutationError)
      setStatus((current) => ({ ...current, error: message }))
      return { error: message }
    } finally {
      if (sync.isActive()) setStatus((current) => ({ ...current, saving: false }))
      if (requestInFlight.current === mutation) requestInFlight.current = null
    }
  }, [refresh, roomId, scope, sync, userId])

  const addExercise = useCallback((targetRoomId, date, exerciseId, exercise) => runMutation(async () => {
    const { data, error: insertError } = await supabase
      .from('workout_entries')
      .insert({
        room_id: targetRoomId,
        workout_date: date,
        exercise_id: exerciseId,
        exercise_name: exercise?.name ?? exerciseId,
        exercise_categories: exercise?.categories ?? [],
        recording_method: exercise?.recordingMethod ?? 'weight-reps',
        created_by: userId,
      })
      .select('id')
      .single()
    return { data, error: insertError }
  }), [runMutation, userId])

  const addCustomExercise = useCallback((input) => {
    const result = addCustomExerciseState(stateRef.current, input)
    if (!result.error) {
      stateRef.current = result.state
      setState(result.state)
    }
    return result
  }, [])

  const removeExercise = useCallback((entryId) => runMutation(async () => {
    const { error: deleteError } = await supabase.rpc('delete_workout_entry', { p_entry_id: entryId })
    return { data: null, error: deleteError }
  }), [runMutation])

  const addSet = useCallback((entryId, targetUserId, currentUserId, input, recordingMethod) => {
    if (targetUserId !== currentUserId || currentUserId !== userId) return Promise.resolve({ error: '본인의 기록만 추가할 수 있어요.' })
    return runMutation(async () => {
      const { data, error: insertError } = await supabase.rpc('add_workout_set', {
        p_entry_id: entryId,
        p_recording_method: recordingMethod,
        ...setPayload(recordingMethod, input),
      })
      return { data, error: insertError }
    })
  }, [runMutation, userId])

  const updateSet = useCallback((setId, currentUserId, input) => {
    const existing = stateRef.current.sets.find((set) => set.id === setId)
    if (!existing || existing.userId !== currentUserId || currentUserId !== userId) return Promise.resolve({ error: '본인의 기록만 수정할 수 있어요.' })
    return runMutation(async () => {
      const { data, error: updateError } = await supabase
        .from('workout_sets')
        .update(updatePayload(existing.recordingMethod, input))
        .eq('id', setId)
        .eq('user_id', userId)
        .select('id')
        .single()
      return { data, error: updateError }
    })
  }, [runMutation, userId])

  const removeSet = useCallback((setId, currentUserId) => {
    if (currentUserId !== userId) return Promise.resolve({ error: '본인의 기록만 삭제할 수 있어요.' })
    return runMutation(async () => {
      const { error: deleteError } = await supabase.rpc('delete_workout_set', { p_set_id: setId })
      return { data: null, error: deleteError }
    })
  }, [runMutation, userId])

  const setAttendance = useCallback((targetRoomId, date, targetUserId, status) => {
    if (targetUserId !== userId) return Promise.resolve({ error: '본인의 참여 상태만 변경할 수 있어요.' })
    return runMutation(async () => {
      const { data, error: upsertError } = await supabase
        .from('workout_attendance')
        .upsert({ room_id: targetRoomId, user_id: userId, attendance_date: date, status }, { onConflict: 'room_id,user_id,attendance_date' })
        .select('room_id')
        .single()
      return { data, error: upsertError }
    })
  }, [runMutation, userId])

  return {
    actions: useMemo(() => ({ addCustomExercise, addExercise, addSet, loadRoomData, removeExercise, removeRoomData: () => ({ error: null }), removeSet, setAttendance, updateSet }), [addCustomExercise, addExercise, addSet, loadRoomData, removeExercise, removeSet, setAttendance, updateSet]),
    error: status.scope === scope ? status.error : null,
    loaded: status.scope === scope && status.loaded,
    loading: status.scope === scope ? status.loading : Boolean(roomId && userId),
    saving: status.scope === scope && status.saving,
    state: readScope === scope ? state : createInitialWorkoutState(),
    storageError: status.scope === scope ? status.error : null,
  }
}
