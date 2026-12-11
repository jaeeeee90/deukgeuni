import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { virtualSetsByEntry } from './virtualSets.js'

export function useRoomAiSets(roomId, date, joined) {
  const [snapshot, setSnapshot] = useState({ key: '', events: [] })
  const [error, setError] = useState('')
  const key = `${roomId ?? ''}:${date}`
  const refresh = useCallback(async () => {
    if (!supabase || !roomId || !joined) return
    const { data, error: loadError } = await supabase.from('room_ai_events')
      .select('kind,source_id,room_id,entry_id,workout_date,recording_method,virtual_set,claimed_at')
      .eq('room_id', roomId).eq('workout_date', date).order('claimed_at', { ascending: true })
    if (loadError) { setError('AI 친구 기록을 불러오지 못했어요.'); return }
    setError('')
    setSnapshot({ key, events: data ?? [] })
  }, [date, joined, key, roomId])
  useEffect(() => {
    if (!supabase || !roomId || !joined) return undefined
    const timer = setTimeout(() => { void refresh() }, 0)
    const channel = supabase.channel(`ai-sets-${roomId}-${date}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'room_ai_events', filter: `room_id=eq.${roomId}` }, () => { void refresh() })
      .subscribe()
    return () => { clearTimeout(timer); void supabase.removeChannel(channel) }
  }, [date, joined, refresh, roomId])
  return { sets: joined && snapshot.key === key ? virtualSetsByEntry(snapshot.events, roomId, date) : new Map(), refresh, error }
}
