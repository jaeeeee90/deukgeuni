import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { AI_FUNCTION_NAME, getAiErrorCode, mapAiError } from './aiClientCore.js'
import { AI_FRIEND_MEMBER } from './aiFriendDisplay.js'

export const AI_FRIEND_ENABLED = import.meta.env.VITE_AI_FRIEND_MVP === 'true'
const pending = new Map()
const refreshed = 'deukgeuni:ai-friend'
const recordPageSize = 100
const AI_EVENT_TIMEOUT_MS = 45000

async function loadAiSets(roomId, date) {
  const rows = []
  for (let offset = 0; ; offset += recordPageSize) {
    const { data, error } = await supabase.from('room_ai_events')
      .select('source_id,entry_id,workout_date,recording_method,virtual_set')
      .eq('room_id', roomId).eq('workout_date', date)
      .order('claimed_at', { ascending: true }).order('source_id', { ascending: true })
      .range(offset, offset + recordPageSize - 1)
    if (error) throw error
    rows.push(...data)
    if (data.length < recordPageSize) return rows
  }
}

async function readFunctionError(error) {
  const response = error?.context
  let body = null
  if (response && typeof response.clone === 'function') {
    try { body = await response.clone().json() } catch { body = null }
  }
  return getAiErrorCode({ status: response?.status ?? 0, body, error })
}

async function invokeAiFriendEvent(body) {
  const sessionResult = await supabase.auth.getSession()
  let session = sessionResult.data?.session ?? null
  if (!session || (session.expires_at && session.expires_at * 1000 <= Date.now() + 60000)) {
    const refreshedSession = await supabase.auth.refreshSession()
    session = refreshedSession.data?.session ?? null
  }
  if (!session) return { data: null, error: { code: 'unauthorized' } }

  const invoke = async () => {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), AI_EVENT_TIMEOUT_MS)
    try {
      return await supabase.functions.invoke(AI_FUNCTION_NAME, { body, signal: controller.signal })
    } finally {
      clearTimeout(timeout)
    }
  }

  let result = await invoke()
  if (result.error && (result.error.context?.status === 401 || result.error.status === 401)) {
    const refreshedSession = await supabase.auth.refreshSession()
    if (refreshedSession.data?.session) result = await invoke()
  }
  return result
}

export function runAiFriendEvent(roomId, action, eventId) {
  if (!AI_FRIEND_ENABLED || !supabase || !roomId || !eventId) return Promise.resolve({ error: null })
  const key = `${roomId}:${action}:${eventId}`
  if (pending.has(key)) return pending.get(key)
  const run = (async () => {
    try {
      const { data, error } = await invokeAiFriendEvent({ roomId, action, eventId })
      if (error || !data?.success) {
        const code = error ? await readFunctionError(error) : getAiErrorCode({ body: data })
        return { error: mapAiError({ code }) }
      }
      if (data.status === 'no_longer_active') return { error: `${AI_FRIEND_MEMBER.name}의 응답이 늦어 이번 기록에 반영하지 못했어요.` }
      if (data.status === 'published') window.dispatchEvent(new CustomEvent(refreshed, { detail: roomId }))
      return { error: null, published: data.status === 'published' }
    } catch (error) {
      return { error: mapAiError({ code: error?.name === 'AbortError' ? 'timeout' : 'unverified_error' }) }
    }
  })().finally(() => pending.delete(key))
  pending.set(key, run)
  return run
}

export function useRoomAiFriend(roomId, userId, date) {
  const enabled = Boolean(AI_FRIEND_ENABLED && supabase && roomId && userId)
  const scope = enabled ? `${userId}:${roomId}:${date}` : ''
  const [data, setData] = useState(null)
  const [mutation, setMutation] = useState(null)
  const current = data?.scope === scope ? data : null
  useEffect(() => {
    if (!scope) return undefined
    let active = true
    let request = 0
    const load = async () => {
      const rev = ++request
      try {
        const [friend, events] = await Promise.all([
          supabase.from('room_ai_friends').select('enabled_since').eq('room_id', roomId).maybeSingle(),
          loadAiSets(roomId, date),
        ])
        if (friend.error) throw new Error('ai_room_load')
        if (active && request === rev) setData({ scope, joined: Boolean(friend.data?.enabled_since), sets: events, error: '' })
      } catch {
        if (active && request === rev) setData({ scope, joined: false, sets: [], error: 'AI 친구 정보를 불러오지 못했어요.' })
      }
    }
    const onChanged = (event) => { if (event.detail === roomId) void load() }
    const onVisible = () => { if (document.visibilityState === 'visible') void load() }
    window.addEventListener(refreshed, onChanged)
    document.addEventListener('visibilitychange', onVisible)
    void load()
    const channel = supabase.channel(`room-ai-friend-${roomId}`)
      .on('postgres_changes', { schema: 'public', table: 'room_ai_friends', event: '*', filter: `room_id=eq.${roomId}` }, load)
      .on('postgres_changes', { schema: 'public', table: 'room_ai_events', event: 'UPDATE', filter: `room_id=eq.${roomId}` }, load)
      .subscribe((status) => { if (status === 'SUBSCRIBED') void load() })
    return () => {
      active = false
      window.removeEventListener(refreshed, onChanged)
      document.removeEventListener('visibilitychange', onVisible)
      void supabase.removeChannel(channel)
    }
  }, [scope, roomId, date])

  const setJoined = useCallback(async (next) => {
    if (!scope) return { error: 'AI 친구 정보를 확인하지 못했어요.' }
    setMutation({ scope, saving: true })
    try {
      const { error } = await supabase.rpc('set_room_ai_friend', { p_room_id: roomId, p_enabled: next })
      if (error) throw error
      setData((old) => old?.scope === scope ? { ...old, joined: next } : old)
      window.dispatchEvent(new CustomEvent(refreshed, { detail: roomId }))
      setMutation({ scope, saving: false })
      return { error: null }
    } catch {
      const error = 'AI 친구 참여 상태를 변경하지 못했어요.'
      setMutation({ scope, saving: false, error })
      return { error }
    }
  }, [roomId, scope])

  return { enabled, joined: current?.joined ?? false, sets: current?.sets ?? [], loading: enabled && !current,
    error: (mutation?.scope === scope ? mutation?.error : '') || current?.error || '',
    saving: mutation?.scope === scope && mutation?.saving, setJoined }
}
