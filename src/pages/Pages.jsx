import { useState } from 'react'
import RoomCard from '../components/RoomCard.jsx'
import RoomIcon from '../components/RoomIcon.jsx'
import FriendsFeaturePage from '../features/friends/FriendsPage.jsx'
import { roomIconOptions } from '../features/rooms/roomData.js'
import { STATISTICS_NOTICE } from './pageContent.js'

export function HomePage({ displayName, onNavigate, onOpenRoom, onRetryRooms, roomError, roomLoading, rooms }) {
  return (
    <>
      <header className="welcome-header">
        <div className="brand-mark" aria-hidden="true">ㄷ</div>
        <p className="eyebrow">친구와 함께하는 운동 기록</p>
        <p className="welcome-user" title={displayName}>안녕하세요, <b>{displayName}</b>님</p>
        <h1>득근이<span className="brand-sparkle" aria-hidden="true">✦</span></h1>
        <p className="welcome-message">오늘도 친구들과 함께 득근!</p>
        <div className="welcome-doodle" aria-hidden="true">✿</div>
      </header>
      <section className="room-section" aria-labelledby="rooms-heading">
        <div className="section-heading">
          <div>
            <p className="section-kicker">LET’S MOVE</p>
            <h2 id="rooms-heading">내 운동방 <span>{rooms.length}</span></h2>
          </div>
          <span className="section-note">오늘도 파이팅!</span>
        </div>
        {roomLoading && <p className="room-sync-note" role="status">온라인 운동방을 불러오고 있어요.</p>}
        {roomError && <div className="room-sync-error" role="alert"><span>{roomError}</span><button type="button" onClick={onRetryRooms}>다시 시도</button></div>}
        {rooms.length === 0 && !roomLoading ? <div className="empty-room-state">
          <span className="empty-workout-icon" aria-hidden="true">🌱</span>
          <p>아직 운동방이 없어요.</p>
          <span>방을 만들거나 친구에게 초대받아 함께 운동을 시작해 보세요.</span>
          <button className="home-button" type="button" onClick={() => onNavigate?.('create')}>방 만들기</button>
        </div> : <div className="room-list">
          {rooms.map((room) => (
            <RoomCard key={room.id} room={room} onSelect={onOpenRoom} />
          ))}
        </div>}
      </section>
    </>
  )
}

export function FriendsPage(props) {
  return <FriendsFeaturePage {...props} />
}

export function CreateRoomPage({ currentUser, onCreateRoom, roomSaving }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [selectedIcon, setSelectedIcon] = useState(`${roomIconOptions[0].symbol}:${roomIconOptions[0].color}`)
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const selected = roomIconOptions.find((option) => `${option.symbol}:${option.color}` === selectedIcon)

  const createRoom = async (event) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const result = await onCreateRoom({ name, description, symbol: selected?.symbol, color: selected?.color }, currentUser)
      if (result?.error === 'invalid-name') setError('운동방 이름은 공백 없이 1~30자로 입력해 주세요.')
      else if (result?.error === 'invalid-description') setError('운동방 설명은 100자 이하로 입력해 주세요.')
      else if (result?.error) setError(result.error)
    } catch {
      setError('운동방을 만들지 못했어요. 잠시 후 다시 시도해 주세요.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <section className="page-section create-room-page" aria-labelledby="create-heading">
      <p className="section-kicker">LET’S WORK OUT TOGETHER</p>
      <h1 className="page-title" id="create-heading">새 운동방 만들기</h1>
      <p className="page-description">함께 운동할 방을 만들고 오늘의 기록을 시작해요.</p>
      <form noValidate onSubmit={createRoom}>
        <label className="field-label" htmlFor="room-name">운동방 이름 <b>필수</b></label>
        <input className="text-field" id="room-name" maxLength="30" placeholder="예: 아침 러닝 크루" value={name} onChange={(event) => setName(event.target.value)} />
        <p className="field-count">{name.length}/30</p>
        <label className="field-label" htmlFor="room-description">운동방 설명 <span>선택</span></label>
        <textarea className="text-field text-area-field" id="room-description" maxLength="100" placeholder="예: 평일 아침 7시, 같이 가볍게 달려요." value={description} onChange={(event) => setDescription(event.target.value)} />
        <p className="field-count">{description.length}/100</p>
        <span className="field-label">운동방 아이콘</span>
        <div className="room-icon-picker" role="radiogroup" aria-label="운동방 아이콘 선택">
          {roomIconOptions.map((option) => {
            const value = `${option.symbol}:${option.color}`
            return <button aria-checked={selectedIcon === value} aria-label={option.label} className={`room-icon-choice room-card__art--${option.color}${selectedIcon === value ? ' is-selected' : ''}`} key={value} onClick={() => setSelectedIcon(value)} role="radio" type="button"><RoomIcon color={option.color} symbol={option.symbol} /></button>
          })}
        </div>
        {error && <p className="field-error room-form-error" role="alert">{error}</p>}
        <button className="home-button create-room-button" disabled={submitting || roomSaving} type="submit">{submitting || roomSaving ? '운동방을 만드는 중…' : '운동방 만들기'}</button>
      </form>
    </section>
  )
}

export function StatisticsPage() {
  return (
    <section className="page-section statistics-page" aria-labelledby="stats-heading">
      <p className="section-kicker">YOUR PROGRESS</p>
      <h1 className="page-title" id="stats-heading">운동 통계</h1>
      <div className="statistics-notice" role="status">
        <span className="statistics-notice__icon" aria-hidden="true">✦</span>
        <p>{STATISTICS_NOTICE}</p>
      </div>
    </section>
  )
}

export function SettingsPage({ onSignOut }) {
  const [signingOut, setSigningOut] = useState(false)
  const [signOutError, setSignOutError] = useState('')

  const signOut = async () => {
    setSigningOut(true)
    setSignOutError('')
    try {
      const result = await onSignOut?.()
      if (result?.error) setSignOutError(result.error)
    } finally {
      setSigningOut(false)
    }
  }

  return (
    <section className="page-section" aria-labelledby="settings-heading">
      <p className="section-kicker">PREFERENCES</p>
      <h1 className="page-title" id="settings-heading">설정</h1>
      <p className="page-description">득근이를 내게 맞게 설정해요.</p>
      <div className="settings-list">
        {[
          ['프로필', '프로필 정보 관리'],
          ['계정', '계정 및 보안'],
          ['앱 정보', '득근이 버전 및 이용 안내'],
        ].map(([title, description]) => (
          <div className="settings-item" key={title}>
            <span className="settings-item__copy">
              <strong>{title}</strong>
              <small>{description}</small>
            </span>
            <span className="settings-item__arrow" aria-hidden="true">›</span>
          </div>
        ))}
      </div>
      <p className="page-footnote">계정 및 앱 설정 기능은 다음 단계에서 준비할게요.</p>
      {signOutError && <p className="field-error settings-error" role="alert">{signOutError}</p>}
      <button className="settings-logout-button" disabled={signingOut} type="button" onClick={signOut}>
        {signingOut ? '로그아웃 중…' : '로그아웃'}
      </button>
    </section>
  )
}
