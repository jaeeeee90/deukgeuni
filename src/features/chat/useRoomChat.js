import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { runAiFriendEvent } from '../ai/useRoomAiFriend.js'
import { AI_FRIEND_MEMBER } from '../ai/aiFriendDisplay.js'
import { CHAT_PAGE_SIZE, normalizeMessage, normalizeMessageInput, normalizeMessages, dedupeMessages } from './chatData.js'

function mapChatError(error) {
  const message = String(error?.message ?? error ?? '').toLowerCase()
  if (message.includes('not authenticated') || error?.code === '42501') return '로그인 세션을 확인해 주세요.'
  if (message.includes('room_messages_content_length')) return '메시지는 1~2,000자로 입력해 주세요.'
  if (message.includes('room_messages')) return '채팅 메시지를 저장하지 못했어요.'
  return '채팅을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
}

function sortMessages(messages) {
  return [...messages].sort((first, second) => String(first.createdAt).localeCompare(String(second.createdAt)))
}

export function useRoomChat(roomId, userId, aiJoined = false) {
  const [messages, setMessages] = useState([])
  const [loading, setLoading] = useState(Boolean(roomId && userId))
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [sending, setSending] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [error, setError] = useState('')
  const [aiNotice, setAiNotice] = useState('')
  const [realtimeError, setRealtimeError] = useState('')
  const channelRef = useRef(null)
  const messagesRef = useRef([])
  const requestId = useRef(0)
  const messageIds = useMemo(() => new Set(messages.map((message) => message.id)), [messages])

  const loadMessages = useCallback(async ({ older = false } = {}) => {
    if (!supabase || !roomId || !userId) {
      setMessages([])
      setLoading(false)
      setHasMore(false)
      return { error: null }
    }
    const currentRequest = requestId.current + 1
    requestId.current = currentRequest
    if (older) setLoadingOlder(true)
    else setLoading(true)
    try {
      let query = supabase.from('room_messages').select('id,room_id,sender_type,sender_user_id,sender_agent_id,content,created_at').eq('room_id', roomId).order('created_at', { ascending: false }).order('id', { ascending: false }).range(0, CHAT_PAGE_SIZE - 1)
      if (older && messagesRef.current[0]?.createdAt) query = query.lt('created_at', messagesRef.current[0].createdAt)
      const { data, error: queryError } = await query
      if (queryError) throw queryError
      if (currentRequest !== requestId.current) return { error: null, stale: true }
      const page = normalizeMessages(data ?? [])
      setHasMore(page.length === CHAT_PAGE_SIZE)
      setMessages((current) => {
        const next = sortMessages(dedupeMessages(older ? [...page, ...current] : page))
        messagesRef.current = next
        return next
      })
      setError('')
      return { error: null }
    } catch (loadError) {
      if (currentRequest !== requestId.current) return { error: null, stale: true }
      setError(mapChatError(loadError))
      return { error: mapChatError(loadError) }
    } finally {
      if (older) setLoadingOlder(false)
      else setLoading(false)
    }
  }, [roomId, userId])

  useEffect(() => {
    messagesRef.current = []
    // Reset messages when room or user changes before the new page arrives.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMessages([])
    setError('')
    setRealtimeError('')
    requestId.current += 1
    if (!supabase || !roomId || !userId) {
      setLoading(false)
      return undefined
    }
    void loadMessages()
    const channel = supabase.channel(`room-chat-${roomId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${roomId}` }, (payload) => {
        const message = normalizeMessage(payload.new)
        if (message) setMessages((current) => {
          const next = sortMessages(dedupeMessages([...current, message]))
          messagesRef.current = next
          return next
        })
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeError('')
          void loadMessages()
        }
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') setRealtimeError('실시간 연결이 끊겼어요. 새 메시지를 확인하려면 다시 시도해 주세요.')
      })
    channelRef.current = channel
    return () => {
      requestId.current += 1
      channelRef.current = null
      void supabase.removeChannel(channel)
    }
  }, [loadMessages, roomId, userId])

  const sendMessage = useCallback(async (value) => {
    const content = normalizeMessageInput(value)
    if (!content) return { error: '메시지를 입력해 주세요.' }
    if (!supabase || !roomId || !userId) return { error: '로그인 세션을 확인해 주세요.' }
    if (sending) return { error: '메시지를 보내는 중이에요.' }
    setSending(true)
    setError('')
    setAiNotice('')
    try {
      const { data, error: insertError } = await supabase.from('room_messages').insert({ room_id: roomId, sender_type: 'user', sender_user_id: userId, content }).select('id,room_id,sender_type,sender_user_id,sender_agent_id,content,created_at').single()
      if (insertError) throw insertError
      const message = normalizeMessage(data)
      if (message) setMessages((current) => {
        const next = sortMessages(dedupeMessages([...current, message]))
        messagesRef.current = next
        return next
      })
      if (aiJoined && message?.id) {
        void runAiFriendEvent(roomId, 'chat', message.id).then((result) => {
          if (result.error) setAiNotice(`메시지는 전송됐지만 ${AI_FRIEND_MEMBER.name}가 이번에 답하지 못했어요.`)
        })
      }
      return { error: null }
    } catch (sendError) {
      const message = mapChatError(sendError)
      setError(message)
      return { error: message }
    } finally {
      setSending(false)
    }
  }, [aiJoined, roomId, sending, userId])

  return {
    actions: { loadMessages, loadOlder: () => loadMessages({ older: true }), sendMessage },
    aiNotice,
    error,
    hasMore,
    loading,
    loadingOlder,
    messageIds,
    messages,
    realtimeError,
    sending,
  }
}
