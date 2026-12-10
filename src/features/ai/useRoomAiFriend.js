import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { createReadSync, subscribeScopedChanges } from '../rooms/readSync.js'

export function useRoomAiFriend(roomId, userId) {
  const enabled = Boolean(supabase && roomId && userId)
  const scope = enabled ? `${userId}:${roomId}` : ''
  const [data, setData] = useState(null)
  const [mutation, setMutation] = useState(null)
  const current = data?.scope === scope ? data : null
  const sync = useMemo(() => createReadSync(scope), [scope])

  const refresh = useCallback(async (options = {}) => {
    if (!scope) return { error: null }
    return sync.load(async (isCurrent) => {
      try {
        const { data: friend, error } = await supabase
          .from('room_ai_friends')
          .select('enabled_since')
          .eq('room_id', roomId)
          .maybeSingle()
        if (error) throw error
        if (!isCurrent()) return { error: null, stale: true }
        const joined = Boolean(friend?.enabled_since)
        setData({ scope, joined, error: '' })
        return { joined, error: null }
      } catch {
        if (!isCurrent()) return { error: null, stale: true }
        const error = '가상 친구 정보를 불러오지 못했어요.'
        setData((old) => ({ scope, joined: old?.scope === scope ? old.joined : false, error }))
        return { error }
      }
    }, options.force !== false)
  }, [roomId, scope, sync])

  useLayoutEffect(() => {
    sync.activate()
    void refresh({ force: false })
    return () => {
      sync.dispose()
    }
  }, [refresh, sync])

  useEffect(() => {
    if (!scope) return undefined
    return subscribeScopedChanges(supabase, `room-ai-friend-${userId}-${roomId}`, [
      { table: 'room_ai_friends', column: 'room_id', ids: [roomId] },
    ], () => { void refresh() })
  }, [refresh, roomId, scope, userId])

  const setJoined = useCallback(async (next) => {
    if (!scope) return { error: '가상 친구 정보를 확인하지 못했어요.' }
    setMutation({ scope, saving: true })
    try {
      const { error } = await supabase.rpc('set_room_ai_friend', { p_room_id: roomId, p_enabled: next })
      if (error) throw error
      if (!sync.isActive()) return { error: null, stale: true }
      const result = await refresh()
      if (sync.isActive()) setMutation({ scope, saving: false })
      return result
    } catch {
      const error = '가상 친구 참여 상태를 변경하지 못했어요.'
      if (sync.isActive()) setMutation({ scope, saving: false, error })
      return { error }
    }
  }, [refresh, roomId, scope, sync])

  return {
    enabled,
    joined: current?.joined ?? false,
    loading: enabled && !current,
    error: (mutation?.scope === scope ? mutation?.error : '') || current?.error || '',
    saving: mutation?.scope === scope && mutation?.saving,
    setJoined,
    refresh,
  }
}
