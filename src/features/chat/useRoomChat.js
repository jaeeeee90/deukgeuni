import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { CHAT_PAGE_SIZE, normalizeMessage, normalizeMessageInput, normalizeMessages } from './chatData.js'
import { applyChatPage, createChatRequestQueue, mergeChatMessages } from './chatRefreshState.js'
import { createEventPayload, aiErrorMessage } from '../ai/aiRequests.js'
import { invokeAi } from '../ai/aiTransport.js'
import { clearFailedAiEvent, readFailedAiEvent, saveFailedAiEvent } from '../ai/aiRetryStore.js'

function mapChatError(error) {
  const message = String(error?.message ?? error ?? '').toLowerCase()
  if (message.includes('not authenticated') || error?.code === '42501') return '로그인 세션을 확인해 주세요.'
  if (message.includes('room_messages_content_length')) return '메시지는 1~2,000자로 입력해 주세요.'
  if (message.includes('room_messages')) return '채팅 메시지를 저장하지 못했어요.'
  return '채팅을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
}

const emptySnapshot = (roomId, userId) => ({ roomId, userId, messages: [], hasMore: false, initialized: false, kind: 'latest' })

export function useRoomChat(roomId, userId, aiJoined = false) {
  const [snapshot, setSnapshot] = useState(() => emptySnapshot(roomId, userId))
  const [loading, setLoading] = useState(Boolean(roomId && userId))
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const [realtimeError, setRealtimeError] = useState('')
  const [aiFailedEvent, setAiFailedEvent] = useState(null)
  const [aiBusy, setAiBusy] = useState(false)
  const scopeRef = useRef(null)
  const { messages, hasMore, kind } = snapshot.roomId === roomId && snapshot.userId === userId ? snapshot : emptySnapshot(roomId, userId)
  const messageIds = useMemo(() => new Set(messages.map((message) => message.id)), [messages])

  const loadMessages = useCallback(({ older = false, queueLatest = false } = {}) => {
    const scope = scopeRef.current
    if (!scope?.active || scope.roomId !== roomId || scope.userId !== userId) return Promise.resolve({ error: null, stale: true })
    return scope.request(older ? 'older' : 'latest', { queueLatest })
  }, [roomId, userId])

  const requestAi = useCallback(async (eventId) => {
    const scope = scopeRef.current
    const payload = createEventPayload('chat', roomId, eventId)
    if (!payload || !scope?.active || scope.roomId !== roomId || scope.userId !== userId) return
    const retryScope = { userId, roomId, kind: 'chat' }
    setAiBusy(true)
    try {
      await invokeAi(supabase, payload)
      clearFailedAiEvent(globalThis.window?.localStorage, retryScope, eventId)
      if (scope.active && scopeRef.current === scope) {
        setAiFailedEvent(null)
        void scope.request('latest', { queueLatest: true })
      }
    } catch (error) {
      saveFailedAiEvent(globalThis.window?.localStorage, retryScope, eventId)
      if (scope.active && scopeRef.current === scope) setAiFailedEvent({ eventId, message: aiErrorMessage(error) })
    } finally {
      if (scope.active && scopeRef.current === scope) setAiBusy(false)
    }
  }, [roomId, userId])

  useEffect(() => {
    const scope = { active: true, roomId, userId, snapshot: emptySnapshot(roomId, userId), sending: false }
    scopeRef.current = scope
    const isCurrent = () => scope.active && scopeRef.current === scope
    const commit = (next) => {
      scope.snapshot = next
      setSnapshot(next)
    }
    // Reset only when the user/room scope changes, never for a refresh.
    setSnapshot(scope.snapshot)
    setError('')
    setRealtimeError('')
    const failedId = readFailedAiEvent(globalThis.window?.localStorage, { userId, roomId, kind: 'chat' })
    setAiFailedEvent(failedId ? { eventId: failedId, message: 'AI 답변이 중단됐어요. 다시 시도해 주세요.' } : null)
    setLoadingOlder(false)
    setSending(false)
    setLoading(Boolean(supabase && roomId && userId))
    scope.request = createChatRequestQueue(async (requestKind) => {
      if (!isCurrent()) return { error: null, stale: true }
      const older = requestKind === 'older'
      if (!supabase || !roomId || !userId) return { error: null }
      if (older) setLoadingOlder(true)
      else if (!scope.snapshot.initialized) setLoading(true)
      try {
        let query = supabase.from('room_messages').select('id,room_id,sender_type,sender_user_id,sender_agent_id,content,created_at').eq('room_id', roomId).order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, CHAT_PAGE_SIZE - 1)
        const first = scope.snapshot.messages[0]
        // Match the compound ordering so equal timestamps do not skip history.
        if (older && first) query = query.or(`created_at.lt.${first.createdAt},and(created_at.eq.${first.createdAt},id.lt.${first.id})`)
        const { data, error: queryError } = await query
        if (!isCurrent()) return { error: null, stale: true }
        if (queryError) throw queryError
        commit(applyChatPage(scope.snapshot, normalizeMessages(data ?? []), { older, pageSize: CHAT_PAGE_SIZE }))
        setError('')
        return { error: null }
      } catch (loadError) {
        if (!isCurrent()) return { error: null, stale: true }
        const message = mapChatError(loadError)
        setError(message)
        return { error: message }
      } finally {
        if (isCurrent()) {
          if (older) setLoadingOlder(false)
          else setLoading(false)
        }
      }
    })
    scope.append = (message, changeKind) => {
      if (message && isCurrent()) commit({ ...scope.snapshot, messages: mergeChatMessages(scope.snapshot.messages, [message]), kind: changeKind })
    }
    if (!supabase || !roomId || !userId) return () => { scope.active = false }
    void scope.request('latest')
    const channel = supabase.channel(`room-chat-${roomId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` }, (payload) => {
        scope.append(normalizeMessage(payload.new), 'realtime')
      })
      .subscribe((status) => {
        if (!isCurrent()) return
        if (status === 'SUBSCRIBED') {
          setRealtimeError('')
          void scope.request('latest', { queueLatest: true })
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setRealtimeError('실시간 연결이 끊겼어요. 새 메시지를 확인하려면 다시 시도해 주세요.')
      })
    return () => {
      scope.active = false
      void supabase.removeChannel(channel)
    }
  }, [roomId, userId])

  const sendMessage = useCallback(async (value) => {
    const content = normalizeMessageInput(value)
    if (!content) return { error: '메시지를 입력해 주세요.' }
    const scope = scopeRef.current
    if (!supabase || !roomId || !userId || !scope?.active || scope.roomId !== roomId || scope.userId !== userId) return { error: '로그인 세션을 확인해 주세요.' }
    if (scope.sending) return { error: '메시지를 보내는 중이에요.' }
    scope.sending = true
    setSending(true)
    setError('')
    const isCurrent = () => scope.active && scopeRef.current === scope
    try {
      const { data, error: insertError } = await supabase.from('room_messages').insert({ room_id: roomId, sender_type: 'user', sender_user_id: userId, content }).select('id,room_id,sender_type,sender_user_id,sender_agent_id,content,created_at').single()
      if (!isCurrent()) return { error: '운동방이 변경되었어요. 대화를 다시 확인해 주세요.', stale: true }
      if (insertError) throw insertError
      scope.append(normalizeMessage(data), 'send')
      if (aiJoined) void requestAi(data.id)
      return { error: null }
    } catch (sendError) {
      const message = mapChatError(sendError)
      if (isCurrent()) setError(message)
      return { error: message }
    } finally {
      scope.sending = false
      if (isCurrent()) setSending(false)
    }
  }, [aiJoined, requestAi, roomId, userId])

  return {
    actions: { loadMessages, loadOlder: () => loadMessages({ older: true }), sendMessage, retryAi: () => aiFailedEvent && requestAi(aiFailedEvent.eventId) },
    aiBusy, aiFailedEvent, error, hasMore, loading, loadingOlder, messageIds, messages, realtimeError, sending, changeKind: kind,
  }
}
