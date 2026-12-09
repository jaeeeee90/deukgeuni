import { AI_FRIEND_MEMBER } from '../ai/aiFriendDisplay.js'

function formatMessageTime(createdAt) {
  return new Intl.DateTimeFormat('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(createdAt))
}

function ChatMessage({ message, isMine, senderName }) {
  const label = message.senderType === 'ai' ? AI_FRIEND_MEMBER.name : message.senderType === 'system' ? '안내' : senderName
  return <article className={`chat-message${isMine ? ' is-mine' : ''}${message.senderType === 'ai' ? ' is-ai' : ''}`}>
    {!isMine && <strong>{label}</strong>}
    <div className="chat-message__body"><p>{message.content}</p><time dateTime={message.createdAt}>{formatMessageTime(message.createdAt)}</time></div>
  </article>
}

export default ChatMessage
