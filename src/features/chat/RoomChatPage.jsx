import ChatInput from './ChatInput.jsx'
import ChatMessageList from './ChatMessageList.jsx'
import { useRoomChat } from './useRoomChat.js'
import './chat.css'

function RoomChatPage({ authUser, members, onBack, room }) {
  const chat = useRoomChat(room.id, authUser?.id)
  const displayMembers = members ?? room.members
  return <section className="room-chat-page" aria-labelledby="room-chat-heading">
    <header className="room-chat-header"><button className="back-button" type="button" onClick={onBack}><span aria-hidden="true">←</span> 운동방으로</button><div><p className="section-kicker">ROOM CHAT</p><h1 id="room-chat-heading">{room.name}</h1><span>{displayMembers.length}명의 운동 친구</span></div></header>
    {chat.realtimeError && <p className="chat-connection-notice" role="status">{chat.realtimeError}</p>}
    {chat.error && <div className="chat-error" role="alert"><span>{chat.error}</span><button type="button" onClick={() => chat.actions.loadMessages()}>다시 시도</button></div>}
    <ChatMessageList currentUserId={authUser?.id} hasMore={chat.hasMore} loadingOlder={chat.loadingOlder} members={displayMembers} messages={chat.messages} onLoadOlder={chat.actions.loadOlder} />

    <ChatInput disabled={chat.loading || chat.sending || Boolean(chat.error && chat.messages.length === 0)} onSend={chat.actions.sendMessage} />
  </section>
}

export default RoomChatPage
