import ChatInput from './ChatInput.jsx'
import ChatMessageList from './ChatMessageList.jsx'
import { useRoomChat } from './useRoomChat.js'
import RefreshButton from '../../components/RefreshButton.jsx'
import { useScreenRefresh } from '../../hooks/useScreenRefresh.js'
import './chat.css'

function RoomChatPage({ authUser, members, onBack, room, aiJoined = false }) {
  const chat = useRoomChat(room.id, authUser?.id, aiJoined)
  const refreshDisabled = !authUser?.id || !room.id || chat.loading
  const { refresh, refreshing, error: refreshError } = useScreenRefresh(() => chat.actions.loadMessages(), { disabled: refreshDisabled })
  const displayMembers = members ?? room.members ?? []
  const scopeKey = `${authUser?.id ?? 'anonymous'}:${room.id}`
  return <section className="room-chat-page" aria-labelledby="room-chat-heading">
    <header className="room-chat-header"><div className="room-chat-header__actions"><button className="back-button" type="button" onClick={onBack}><span aria-hidden="true">←</span> 운동방으로</button><RefreshButton onRefresh={refresh} refreshing={refreshing} disabled={refreshDisabled} /></div><div><p className="section-kicker">ROOM CHAT</p><h1 id="room-chat-heading">{room.name}</h1><span>{displayMembers.length}명의 운동 친구</span></div></header>
    {chat.realtimeError && <p className="chat-connection-notice" role="status">{chat.realtimeError}</p>}
    {(chat.error || refreshError) && <div className="chat-error" role="alert"><span>{chat.error || refreshError}</span><button type="button" disabled={refreshing || refreshDisabled} onClick={refresh}>다시 시도</button></div>}
    {chat.aiBusy && <p className="chat-connection-notice" role="status">AI 친구가 답장을 작성하고 있어요.</p>}
    {chat.aiFailedEvent && <div className="chat-error" role="alert"><span>채팅은 저장됐어요. {chat.aiFailedEvent.message}</span><button type="button" disabled={chat.aiBusy} onClick={chat.actions.retryAi}>AI 다시 시도</button></div>}
    <ChatMessageList changeKind={chat.changeKind} currentUserId={authUser?.id} hasMore={chat.hasMore} loadingOlder={chat.loadingOlder} members={displayMembers} messages={chat.messages} onLoadOlder={chat.actions.loadOlder} scrollKey={`${authUser?.id ?? 'anonymous'}:${room.id}`} />

    <ChatInput key={scopeKey} draftKey={`deukgeuni:chat-draft:${scopeKey}`} disabled={chat.loading || chat.sending || Boolean(chat.error && chat.messages.length === 0)} onSend={chat.actions.sendMessage} />
  </section>
}

export default RoomChatPage
