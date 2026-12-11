import { useLayoutEffect, useMemo, useRef } from 'react'
import { captureChatScroll, restoreChatScroll, shouldRestoreChatScroll, shouldScrollToBottom } from './chatRefreshState.js'
import ChatMessage from './ChatMessage.jsx'
import { useSessionState } from '../../hooks/useSessionState.js'

function dayKey(createdAt) {
  const date = new Date(createdAt)
  return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(date)
}

function ChatMessageList({ changeKind, currentUserId, hasMore, loadingOlder, members, messages, onLoadOlder, scrollKey }) {
  const listRef = useRef(null)
  const scrollSnapshot = useRef(null)
  const didRestore = useRef(false)
  const [savedScrollTop, setSavedScrollTop] = useSessionState(`deukgeuni:chat-scroll:${scrollKey}`, null)
  const initialized = useRef(false)
  const previousUpdate = useRef(null)
  const memberNames = useMemo(() => new Map(members.map((member) => [member.id, member.name])), [members])
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    if (!didRestore.current && messages.length) {
      didRestore.current = true
      if (shouldRestoreChatScroll({ initialized: initialized.current, savedScrollTop })) {
        list.scrollTop = savedScrollTop
        initialized.current = true
      } else list.scrollTop = list.scrollHeight
    } else if (messages.length && shouldScrollToBottom({ initial: false, kind: changeKind, nearBottom: scrollSnapshot.current?.nearBottom, changed: previousUpdate.current?.messages !== messages || previousUpdate.current?.kind !== changeKind })) {
      list.scrollTop = list.scrollHeight
    } else if (scrollSnapshot.current) {
      restoreChatScroll(list, scrollSnapshot.current)
    }
    previousUpdate.current = { messages, kind: changeKind }
    if (messages.length) initialized.current = true
    scrollSnapshot.current = captureChatScroll(list)
  }, [messages, changeKind, hasMore, loadingOlder, savedScrollTop])
  let previousDay = ''
  return <div ref={listRef} className="chat-message-list" role="log" aria-live="polite" onScroll={() => { const list = listRef.current; if (!list) return; scrollSnapshot.current = captureChatScroll(list); setSavedScrollTop(list.scrollTop) }}>
    {hasMore && <button className="chat-load-older" disabled={loadingOlder} type="button" onClick={onLoadOlder}>{loadingOlder ? '이전 메시지 불러오는 중…' : '이전 메시지 불러오기'}</button>}
    {messages.length === 0 ? <div className="chat-empty"><span aria-hidden="true">💬</span><strong>아직 대화가 없어요.</strong><p>친구들에게 먼저 인사를 건네 보세요.</p></div> : messages.map((message) => { const currentDay = dayKey(message.createdAt); const separator = currentDay !== previousDay; previousDay = currentDay; return <div key={message.id} data-message-id={message.id}>{separator && <div className="chat-date-divider"><span>{currentDay}</span></div>}<ChatMessage isMine={message.senderUserId === currentUserId && message.senderType !== 'ai'} message={message} senderName={memberNames.get(message.senderUserId ?? message.senderAgentId) ?? (message.senderType === 'ai' ? '김가상' : '운동방 회원')} /></div> })}
  </div>
}

export default ChatMessageList
