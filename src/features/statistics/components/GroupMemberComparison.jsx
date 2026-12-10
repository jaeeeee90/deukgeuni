import { useMemo } from 'react'
import { useSessionState } from '../../../hooks/useSessionState.js'
import { formatDistance, formatDuration, formatNumber, formatWeight } from '../statisticsFormatters.js'

const metricOptions = [
  { id: 'setCount', label: '세트 수', unit: '세트' },
  { id: 'volume', label: '중량 볼륨', unit: 'kg' },
  { id: 'totalReps', label: '총 반복', unit: '회' },
  { id: 'totalDurationSeconds', label: '운동 시간', unit: '시간' },
  { id: 'totalDistanceKm', label: '운동 거리', unit: 'km' },
]
const colors = ['#6e9aff', '#f5a36c', '#72d6b0', '#d58cff', '#f47f9c', '#e6d36a']

function metricValue(member, metric) {
  const metrics = member.metrics
  if (metric === 'setCount') return { value: member.setCount, available: member.setCount > 0 }
  if (metric === 'volume') return { value: metrics['weight-reps'].volume, available: metrics['weight-reps'].setCount > 0 }
  if (metric === 'totalReps') return { value: metrics['weight-reps'].totalReps + metrics.reps.totalReps, available: metrics['weight-reps'].setCount + metrics.reps.setCount > 0 }
  if (metric === 'totalDurationSeconds') return { value: metrics.duration.totalDurationSeconds + metrics['duration-distance'].totalDurationMinutes * 60, available: metrics.duration.setCount + metrics['duration-distance'].recordCount > 0 }
  return { value: metrics['duration-distance'].totalDistanceKm, available: metrics['duration-distance'].recordCount > 0 }
}

function display(value, metric) {
  if (!value.available) return '기록 없음'
  if (metric === 'volume') return formatWeight(value.value)
  if (metric === 'totalReps') return `${formatNumber(value.value, 0)}회`
  if (metric === 'totalDurationSeconds') return formatDuration(value.value)
  if (metric === 'totalDistanceKm') return formatDistance(value.value)
  return `${formatNumber(value.value, 0)}세트`
}

function GroupMemberComparison({ members, currentUserId, sessionKey }) {
  const [metric, setMetric] = useSessionState(`${sessionKey}:members:metric`, 'setCount')
  const values = useMemo(() => members.map((member) => ({ member, result: metricValue(member, metric) })), [members, metric])
  const max = Math.max(...values.map(({ result }) => result.available ? result.value : 0), 0)
  return <section className="statistics-section" aria-labelledby="group-member-comparison-heading"><div className="statistics-section-heading"><div><p className="statistics-kicker">MEMBER COMPARISON</p><h2 id="group-member-comparison-heading">회원별 운동량 비교</h2></div><select className="statistics-inline-select" value={metric} onChange={(event) => setMetric(event.target.value)} aria-label="회원별 운동량 지표">{metricOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></div><div className="member-comparison-list">{values.map(({ member, result }, index) => <div className="member-comparison-row" key={member.userId}><div className="member-comparison-name"><i style={{ background: colors[index % colors.length] }} /><span>{member.name}{member.userId === currentUserId && <em>나</em>}</span><b>{display(result, metric)}</b></div><div className="member-comparison-track"><i style={{ width: result.available && max ? `${result.value / max * 100}%` : '0%', background: colors[index % colors.length] }} /></div></div>)}</div></section>
}

export default GroupMemberComparison
