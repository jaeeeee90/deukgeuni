import { useMemo } from 'react'
import { useSessionState } from '../../../hooks/useSessionState.js'
import { createMonthCalendar, toDateKey } from '../statisticsDates.js'
import { formatDate, formatDistance, formatDuration, formatNumber, formatWeight } from '../statisticsFormatters.js'

const colors = ['#6e9aff', '#f5a36c', '#72d6b0', '#d58cff', '#f47f9c', '#e6d36a']

function shiftMonth(monthKey, amount) {
  const [year, month] = monthKey.split('-').map(Number)
  const next = new Date(Date.UTC(year, month - 1 + amount, 1))
  return `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`
}

function metricsLabels(metrics) {
  const labels = []
  const volume = metrics['weight-reps']?.volume ?? 0
  const reps = (metrics['weight-reps']?.totalReps ?? 0) + (metrics.reps?.totalReps ?? 0)
  const seconds = (metrics.duration?.totalDurationSeconds ?? 0) + ((metrics['duration-distance']?.totalDurationMinutes ?? 0) * 60)
  const distance = metrics['duration-distance']?.totalDistanceKm ?? 0
  if (volume > 0) labels.push(formatWeight(volume))
  if (reps > 0) labels.push(`${formatNumber(reps, 0)}회`)
  if (seconds > 0) labels.push(formatDuration(seconds))
  if (distance > 0) labels.push(formatDistance(distance))
  return labels
}

function GroupWorkoutCalendar({ activeDates, dailyDetails, members, range, initialDate, sessionKey }) {
  const [month, setMonth] = useSessionState(`${sessionKey}:calendar:month`, (initialDate ?? toDateKey(new Date())).slice(0, 7))
  const [selectedDate, setSelectedDate] = useSessionState(`${sessionKey}:calendar:date`, null)
  const weeks = useMemo(() => createMonthCalendar(month, activeDates, range), [activeDates, month, range])
  const detail = dailyDetails.find((item) => item.date === selectedDate)
  const today = toDateKey(new Date())
  const memberColors = new Map(members.map((member, index) => [member.userId, colors[index % colors.length]]))

  return <section className="statistics-section group-calendar-section" aria-labelledby="group-calendar-heading">
    <div className="statistics-section-heading"><div><p className="statistics-kicker">GROUP CALENDAR</p><h2 id="group-calendar-heading">그룹 운동 달력</h2></div><div className="calendar-month-controls"><button type="button" aria-label="이전 달" onClick={() => setMonth((current) => shiftMonth(current, -1))}>‹</button><strong>{month.replace('-', '.')}</strong><button type="button" aria-label="다음 달" onClick={() => setMonth((current) => shiftMonth(current, 1))}>›</button></div></div>
    <div className="calendar-weekdays" aria-hidden="true">{['월', '화', '수', '목', '금', '토', '일'].map((day) => <span key={day}>{day}</span>)}</div>
    <div className="statistics-calendar-grid">{weeks.flat().map((day) => { const item = dailyDetails.find((detailItem) => detailItem.date === day.date); return <button className={`calendar-day${day.currentMonth ? '' : ' is-outside'}${day.hasWorkout ? ' has-workout' : ''}${day.inRange ? '' : ' is-out-of-range'}${day.date === today ? ' is-today' : ''}${day.date === selectedDate ? ' is-selected' : ''}`} key={day.date} type="button" disabled={!day.inRange} onClick={() => setSelectedDate(day.date)} aria-label={`${formatDate(day.date)}${item ? ` ${item.memberCount}명 운동` : ''}`}><span>{day.day}</span>{item && <i className="group-calendar-count" aria-hidden="true">{item.memberCount}</i>}</button> })}</div>
    <div className="group-member-legend">{members.map((member, index) => <span key={member.userId}><i style={{ background: colors[index % colors.length] }} />{member.name}</span>)}</div>
    {detail ? <div className="calendar-detail group-calendar-detail" aria-live="polite"><div><strong>{formatDate(detail.date)}</strong><span>{detail.memberCount}명 · {detail.members.reduce((sum, member) => sum + member.setCount, 0)}세트</span></div>{detail.members.filter((member) => member.setCount > 0).map((member) => <div className="group-day-member" key={member.userId}><div><i style={{ background: memberColors.get(member.userId) }} /><span>{member.name}</span></div><small>{member.exercises.join(' · ')} · {member.setCount}세트 · {metricsLabels(member.metrics).join(' · ') || '기록 없음'}</small></div>)}</div> : <p className="statistics-help">날짜를 선택하면 회원별 운동 기록을 볼 수 있어요.</p>}
  </section>
}

export default GroupWorkoutCalendar
