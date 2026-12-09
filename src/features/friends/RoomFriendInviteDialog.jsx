import { useRef, useState } from 'react'
import { AI_FRIEND_MEMBER } from '../ai/aiFriendDisplay.js'
import { getRoomInviteSelection } from './roomFriendInvitationData.js'
import { useRoomFriendInvitationStore } from './useRoomFriendInvitationStore.js'

function FriendAvatar({ name, avatarUrl }) {
  if (avatarUrl) return <img className="friend-avatar friend-avatar--image" src={avatarUrl} alt="" />
  return <span className="friend-avatar friend-avatar--1" aria-hidden="true">{name?.slice(0, 1) ?? '?'}</span>
}

function getOptionStatus(option) {
  if (option.isMember) return '이미 참여 중'
  if (option.isPending) return '초대 대기 중'
  return '초대 가능'
}

function RoomFriendInviteDialog({ room, user, onClose, ai }) {
  const store = useRoomFriendInvitationStore(room, user)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [notice, setNotice] = useState('')
  const inFlight = useRef(false)
  const canManageAi = ai?.enabled && room.creatorId === user?.id
  const options = canManageAi ? [{ userId: AI_FRIEND_MEMBER.id, name: AI_FRIEND_MEMBER.name, isAi: true, isMember: ai.joined, loading: ai.loading }, ...store.options] : store.options
  const { inviteAi, friendIds } = getRoomInviteSelection(options, selectedIds)
  const selectionCount = Number(inviteAi) + friendIds.length
  const busy = store.saving || Boolean(canManageAi && ai.saving)

  const toggle = (userId) => {
    setSelectedIds((current) => {
      const next = new Set(current)
      if (next.has(userId)) next.delete(userId)
      else next.add(userId)
      return next
    })
  }

  const submit = async () => {
    if (inFlight.current || busy || !selectionCount) return
    inFlight.current = true
    try {
      const aiResult = inviteAi ? await ai.setJoined(true) : null
      if (aiResult && !aiResult.error) {
        setSelectedIds((current) => new Set([...current].filter((id) => id !== AI_FRIEND_MEMBER.id)))
      }
      const result = friendIds.length ? await store.actions.sendInvitations(friendIds) : null
      const data = result?.data ?? []
      const parts = []
      if (aiResult && !aiResult.error) parts.push(`${AI_FRIEND_MEMBER.name}가 참여했어요.`)
      if (data.length) {
        const sentCount = data.filter((item) => item.status === 'sent').length
        const pendingCount = data.filter((item) => item.status === 'pending').length
        const memberCount = data.filter((item) => item.status === 'already_member').length
        if (sentCount > 0) parts.push(`${sentCount}명에게 초대를 보냈어요.`)
        if (pendingCount > 0) parts.push(`${pendingCount}명은 이미 초대 대기 중이에요.`)
        if (memberCount > 0) parts.push(`${memberCount}명은 이미 참여 중이에요.`)
        const processedIds = new Set(data.map((item) => item.userId))
        setSelectedIds((current) => new Set([...current].filter((id) => !processedIds.has(id))))
      }
      setNotice(parts.join(' ') || (aiResult?.error || result?.error ? '' : '초대 결과를 확인해 주세요.'))
    } finally {
      inFlight.current = false
    }
  }

  const removeAi = async () => {
    if (inFlight.current || busy) return
    inFlight.current = true
    try {
      const result = await ai.setJoined(false)
      setNotice(result.error ? '' : `${AI_FRIEND_MEMBER.name}를 내보냈어요.`)
    } finally {
      inFlight.current = false
    }
  }

  return <div className="workout-modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
    <section className="room-friend-invite-dialog" role="dialog" aria-modal="true" aria-labelledby="room-friend-invite-title">
      <div className="room-manage-dialog__heading">
        <div><p className="section-kicker">INVITE FRIENDS</p><h3 id="room-friend-invite-title">친구 초대</h3></div>
        <button className="picker-close" disabled={busy} type="button" aria-label="친구 초대 닫기" onClick={onClose}>×</button>
      </div>
      <p className="room-friend-invite-description"><b>{room.name}</b>에서 함께 운동할 친구를 선택해 주세요.</p>
      {store.loading && <p className="friend-loading" role="status">친구목록을 불러오고 있어요.</p>}
      {!store.loading && options.length === 0 && <p className="friend-empty-state">초대할 수 있는 친구가 없어요. 먼저 친구를 추가해 주세요.</p>}
      {options.length > 0 && <ul className="room-friend-invite-list">
        {options.map((option) => {
          const disabled = option.isMember || option.isPending || option.loading || busy || (!option.isAi && store.loading)
          const joinedAi = option.isAi && option.isMember
          const RowContent = joinedAi ? 'div' : 'label'
          return <li className={`room-friend-invite-item${disabled ? ' is-disabled' : ''}`} key={option.userId}>
            <RowContent className="room-friend-invite-content">
              {!joinedAi && <input checked={selectedIds.has(option.userId) && !option.isMember && !option.isPending} disabled={disabled} type="checkbox" onChange={() => toggle(option.userId)} />}
              <FriendAvatar avatarUrl={option.avatarUrl} name={option.name} />
              <span className="room-friend-invite-identity"><span className="friend-name">{option.name}</span>{option.isAi && <small className="room-friend-invite-subtitle">가상 친구</small>}</span>
            </RowContent>
            {joinedAi ? <button className="secondary-action room-friend-invite-remove" disabled={busy} type="button" aria-label={`${option.name} 내보내기`} onClick={removeAi}>내보내기</button> : <span className={`room-friend-invite-status${option.isMember || option.isPending || option.loading ? ' is-muted' : ''}`}>{option.loading ? '확인 중' : getOptionStatus(option)}</span>}
          </li>
        })}
      </ul>}
      {store.error && <p className="field-error" role="alert">{store.error}</p>}
      {canManageAi && ai.error && <p className="field-error" role="alert">{ai.error}</p>}
      {notice && <p className="friend-action-status" role="status">{notice}</p>}
      <div className="room-friend-invite-actions">
        <button className="secondary-action" disabled={busy} type="button" onClick={onClose}>닫기</button>
        <button className="home-button" disabled={busy || !selectionCount || (store.loading && friendIds.length > 0)} type="button" onClick={submit}>{busy ? '처리 중…' : `초대 보내기${selectionCount ? ` (${selectionCount})` : ''}`}</button>
      </div>
    </section>
  </div>
}

export default RoomFriendInviteDialog
