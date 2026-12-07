import { useEffect, useMemo, useRef } from 'react'
import ChatMessage from './ChatMessage.jsx'

function dayKey(createdAt) {
  const date = new Date(createdAt)
  return new Intl.DateTimeFormat('ko-KR', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' }).format(date)
}

function ChatMessageList({ currentUserId, hasMore, loadingOlder, members, messages, onLoadOlder }) {
  const endRef = useRef(null)
  const memberNames = useMemo(() => new Map(members.map((member) => [member.id, member.name])), [members])
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' })
  }, [messages.length])
  let previousDay = ''
  return <div className="chat-message-list" role="log" aria-live="polite">
    {hasMore && <button className="chat-load-older" disabled={loadingOlder} type="button" onClick={onLoadOlder}>{loadingOlder ? '이전 메시지 불러오는 중…' : '이전 메시지 불러오기'}</button>}
    {messages.length === 0 ? <div className="chat-empty"><span aria-hidden="true">💬</span><strong>아직 대화가 없어요.</strong><p>친구들에게 먼저 인사를 건네 보세요.</p></div> : messages.map((message) => { const currentDay = dayKey(message.createdAt); const separator = currentDay !== previousDay; previousDay = currentDay; return <div key={message.id}>{separator && <div className="chat-date-divider"><span>{currentDay}</span></div>}<ChatMessage isMine={message.senderUserId === currentUserId} message={message} senderName={memberNames.get(message.senderUserId) ?? '운동방 회원'} /></div> })}
    <div ref={endRef} />
  </div>
}

export default ChatMessageList
