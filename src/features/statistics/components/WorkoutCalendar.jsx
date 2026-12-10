import { useMemo } from 'react'
import { useSessionState } from '../../../hooks/useSessionState.js'
import { createMonthCalendar, toDateKey } from '../statisticsDates.js'
import { formatDate, formatDistance, formatDuration, formatNumber, formatWeight } from '../statisticsFormatters.js'

function shiftMonth(monthKey, amount) {
  const [year, month] = monthKey.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1 + amount, 1))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`
}

function getDailyMetricLabels(metrics) {
  const labels = []
  const weightVolume = metrics['weight-reps']?.volume ?? 0
  const totalReps = (metrics['weight-reps']?.totalReps ?? 0) + (metrics.reps?.totalReps ?? 0)
  const totalSeconds = (metrics.duration?.totalDurationSeconds ?? 0) + ((metrics['duration-distance']?.totalDurationMinutes ?? 0) * 60)
  const distance = metrics['duration-distance']?.totalDistanceKm ?? 0
  if (weightVolume > 0) labels.push(formatWeight(weightVolume))
  if (totalReps > 0) labels.push(`${formatNumber(totalReps, 0)}회`)
  if (totalSeconds > 0) labels.push(formatDuration(totalSeconds))
  if (distance > 0) labels.push(formatDistance(distance))
  return labels
}

function WorkoutCalendar({ activeDates, dailyDetails, range, initialDate, onSelect, sessionKey }) {
  const [month, setMonth] = useSessionState(`${sessionKey}:calendar:month`, (initialDate ?? toDateKey(new Date())).slice(0, 7))
  const [selectedDate, setSelectedDate] = useSessionState(`${sessionKey}:calendar:date`, null)
  const weeks = useMemo(() => createMonthCalendar(month, activeDates, range), [activeDates, month, range])
  const detail = dailyDetails.find((item) => item.date === selectedDate)
  const today = toDateKey(new Date())

  const selectDate = (date) => {
    setSelectedDate(date)
    onSelect?.(date)
  }

  return <section className="statistics-section workout-calendar-section" aria-labelledby="statistics-calendar-heading">
    <div className="statistics-section-heading">
      <div><p className="statistics-kicker">WORKOUT CALENDAR</p><h2 id="statistics-calendar-heading">운동 달력</h2></div>
      <div className="calendar-month-controls"><button type="button" aria-label="이전 달" onClick={() => setMonth((current) => shiftMonth(current, -1))}>‹</button><strong>{month.replace('-', '.')}</strong><button type="button" aria-label="다음 달" onClick={() => setMonth((current) => shiftMonth(current, 1))}>›</button></div>
    </div>
    <div className="calendar-weekdays" aria-hidden="true">{['월', '화', '수', '목', '금', '토', '일'].map((day) => <span key={day}>{day}</span>)}</div>
    <div className="statistics-calendar-grid">
      {weeks.flat().map((day) => <button className={`calendar-day${day.currentMonth ? '' : ' is-outside'}${day.hasWorkout ? ' has-workout' : ''}${day.inRange ? '' : ' is-out-of-range'}${day.date === today ? ' is-today' : ''}${day.date === selectedDate ? ' is-selected' : ''}`} key={day.date} type="button" disabled={!day.inRange} onClick={() => selectDate(day.date)} aria-label={`${formatDate(day.date)}${day.hasWorkout ? ' 운동 기록 있음' : ''}`}><span>{day.day}</span>{day.hasWorkout && <i aria-hidden="true" />}</button>)}
    </div>
    {detail ? <div className="calendar-detail" aria-live="polite"><div><strong>{formatDate(detail.date)}</strong><span>{formatNumber(detail.setCount, 0)}세트</span></div><div className="calendar-detail-metrics">{getDailyMetricLabels(detail.metrics).map((label) => <span key={label}>{label}</span>)}</div>{detail.rooms.map((room) => <div className="calendar-detail-room" key={room.roomId}><span>{room.roomName}</span><small>{room.exercises.join(' · ')} · {room.setCount}세트</small></div>)}</div> : <p className="statistics-help">운동 기록이 있는 날짜를 선택하면 상세 기록을 볼 수 있어요.</p>}
  </section>
}

export default WorkoutCalendar
