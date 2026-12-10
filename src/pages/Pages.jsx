import { useState } from 'react'
import RoomCard from '../components/RoomCard.jsx'
import RoomIcon from '../components/RoomIcon.jsx'
import DumbbellLogo from '../components/DumbbellLogo.jsx'
import FriendsFeaturePage from '../features/friends/FriendsPage.jsx'

import StatisticsFeaturePage from '../features/statistics/StatisticsPage.jsx'
import { isAnonymousUser } from '../features/auth/authData.js'
import { roomIconOptions } from '../features/rooms/roomData.js'
import RefreshButton from '../components/RefreshButton.jsx'
import { useScreenRefresh } from '../hooks/useScreenRefresh.js'

export function HomePage({ displayName, onNavigate, onOpenRoom, onRetryRooms, roomError, roomLoading, rooms }) {
  const { refresh, refreshing, error } = useScreenRefresh(() => onRetryRooms?.({ force: true }))
  return (
    <>
      <header className="welcome-header">
        <div className="welcome-header__brand">
          <DumbbellLogo className="welcome-dumbbell" />
          <div className="welcome-header__identity">
            <h1 className="welcome-wordmark">득근이<span aria-hidden="true">.</span></h1>
            <p className="welcome-message">친구들과 함께하는 운동기록</p>
          </div>
        </div>
        <p className="welcome-user" title={displayName}>{displayName}님</p>
      </header>
      <section className="room-section" aria-labelledby="rooms-heading">
        <div className="section-heading">
          <div>
            <h2 id="rooms-heading">내 운동방 <span>{rooms.length}</span></h2>
          </div>
          <RefreshButton onRefresh={refresh} refreshing={refreshing || roomLoading} />
        </div>
        {roomLoading && <p className="room-sync-note" role="status">온라인 운동방을 불러오고 있어요.</p>}
        {roomError && <div className="room-sync-error" role="alert"><span>{roomError}</span><button type="button" onClick={onRetryRooms}>다시 시도</button></div>}
        {error && !roomError && <div className="screen-refresh-error" role="alert"><span>{error}</span><button type="button" onClick={refresh}>다시 시도</button></div>}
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

export function StatisticsPage(props) {
  return <StatisticsFeaturePage {...props} />
}

export function SettingsPage({ authUser, onSignOut }) {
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
      {isAnonymousUser(authUser) && <div className="guest-account-notice"><strong>체험 계정으로 사용 중이에요.</strong><p>로그아웃하거나 브라우저 데이터를 삭제하면 이 체험 계정에 다시 접근하기 어려울 수 있어요. 다른 기기에서는 계정을 복구할 수 없어요.</p></div>}

      {signOutError && <p className="field-error settings-error" role="alert">{signOutError}</p>}
      <button className="settings-logout-button" disabled={signingOut} type="button" onClick={signOut}>
        {signingOut ? '로그아웃 중…' : '로그아웃'}
      </button>
    </section>
  )
}
