import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'

export function useRoomAiFriend(roomId, userId) {
  const enabled = Boolean(supabase && roomId && userId)
  const scope = enabled ? `${userId}:${roomId}` : ''
  const [data, setData] = useState(null)
  const [mutation, setMutation] = useState(null)
  const current = data?.scope === scope ? data : null

  useEffect(() => {
    if (!scope) return undefined
    let active = true
    const load = async () => {
      try {
        const { data: friend, error } = await supabase
          .from('room_ai_friends')
          .select('enabled_since')
          .eq('room_id', roomId)
          .maybeSingle()
        if (error) throw error
        if (active) setData({ scope, joined: Boolean(friend?.enabled_since), error: '' })
      } catch {
        if (active) setData({ scope, joined: false, error: '가상 친구 정보를 불러오지 못했어요.' })
      }
    }
    void load()
    const channel = supabase.channel(`room-ai-friend-${roomId}`)
      .on('postgres_changes', { schema: 'public', table: 'room_ai_friends', event: '*', filter: `room_id=eq.${roomId}` }, load)
      .subscribe((status) => { if (status === 'SUBSCRIBED') void load() })
    return () => {
      active = false
      void supabase.removeChannel(channel)
    }
  }, [roomId, scope])

  const setJoined = useCallback(async (next) => {
    if (!scope) return { error: '가상 친구 정보를 확인하지 못했어요.' }
    setMutation({ scope, saving: true })
    try {
      const { error } = await supabase.rpc('set_room_ai_friend', { p_room_id: roomId, p_enabled: next })
      if (error) throw error
      setData((old) => old?.scope === scope ? { ...old, joined: next } : old)
      setMutation({ scope, saving: false })
      return { error: null }
    } catch {
      const error = '가상 친구 참여 상태를 변경하지 못했어요.'
      setMutation({ scope, saving: false, error })
      return { error }
    }
  }, [roomId, scope])

  return {
    enabled,
    joined: current?.joined ?? false,
    loading: enabled && !current,
    error: (mutation?.scope === scope ? mutation?.error : '') || current?.error || '',
    saving: mutation?.scope === scope && mutation?.saving,
    setJoined,
  }
}
