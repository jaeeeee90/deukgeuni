import { useMemo } from 'react'
import { useSessionState } from '../../../hooks/useSessionState.js'
import { formatDate, formatDistance, formatDuration, formatNumber, formatReps, formatWeight } from '../statisticsFormatters.js'
import { getTrendMetricOptions, selectTrendValue } from '../statisticsViewData.js'
import MultiSeriesTrendChart from './MultiSeriesTrendChart.jsx'

function recordValue(record) {
  if (!record) return '기록 없음'
  if (record.metric === 'weight') return formatWeight(record.value)
  if (record.metric === 'reps') return formatReps(record.value)
  if (record.metric === 'durationSeconds') return formatDuration(record.value)
  if (record.metric === 'distanceKm') return formatDistance(record.value)
  return formatNumber(record.value, 1)
}

function secondaryValue(record) {
  return record?.metric === 'distanceKm' && record.maxDurationMinutes ? `최장 시간 ${formatDuration(record.maxDurationMinutes * 60)}` : null
}

function GroupExerciseComparison({ exercises, period, sessionKey }) {
  const [query, setQuery] = useSessionState(`${sessionKey}:exercise:query`, '')
  const [selectedKey, setSelectedKey] = useSessionState(`${sessionKey}:exercise:selected`, exercises[0]?.key ?? '')
  const [visibleMembers, setVisibleMembers] = useSessionState(`${sessionKey}:exercise:members`, null)
  const selected = exercises.find((item) => item.key === selectedKey) ?? exercises[0]
  const options = useMemo(() => exercises.filter((item) => item.exerciseName.toLocaleLowerCase('ko').includes(query.trim().toLocaleLowerCase('ko'))), [exercises, query])
  const metricOptions = selected ? getTrendMetricOptions(selected.recordingMethod) : []
  const [metric, setMetric] = useSessionState(`${sessionKey}:exercise:metric`, metricOptions[0]?.id ?? '')
  const currentMetric = metricOptions.some((item) => item.id === metric) ? metric : metricOptions[0]?.id
  const selectedMemberIds = visibleMembers ?? selected?.members.map((member) => member.userId) ?? []
  const series = selected?.members.filter((member) => selectedMemberIds.includes(member.userId)).map((member) => ({ ...member, trend: member.trend.map((point) => ({ date: point.date, value: selectTrendValue(point, currentMetric) })) })) ?? []

  if (!exercises.length) return <section className="statistics-section"><div className="statistics-section-heading"><div><p className="statistics-kicker">EXERCISE COMPARISON</p><h2>종목별 회원 비교</h2></div></div><div className="statistics-empty">선택한 기간에 비교할 운동 기록이 없어요.</div></section>
  const toggleMember = (userId) => setVisibleMembers((current) => { const next = new Set(current ?? selected.members.map((member) => member.userId)); if (next.has(userId)) next.delete(userId); else next.add(userId); return [...next] })
  return <section className="statistics-section" aria-labelledby="group-exercise-heading"><div className="statistics-section-heading"><div><p className="statistics-kicker">EXERCISE COMPARISON</p><h2 id="group-exercise-heading">종목별 회원 비교</h2></div></div><label className="statistics-search"><span>운동 종목 검색</span><input value={query} placeholder="운동 이름 검색" onChange={(event) => setQuery(event.target.value)} /></label><div className="exercise-choice-list statistics-exercise-list">{options.map((item) => <button className={item.key === selected?.key ? 'is-selected' : ''} key={item.key} type="button" onClick={() => { setSelectedKey(item.key); setMetric(getTrendMetricOptions(item.recordingMethod)[0]?.id ?? ''); setVisibleMembers(null) }}>{item.exerciseName}<small>{item.recordingMethod}</small></button>)}</div>{selected && <div className="group-exercise-detail"><div className="exercise-progress-heading"><div><strong>{selected.exerciseName}</strong><span>{selected.recordingMethod} · {period === 'all' ? '전체 기간' : '선택 기간'}</span></div><select value={currentMetric} onChange={(event) => setMetric(event.target.value)} aria-label="회원 비교 지표">{metricOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></div><div className="group-member-checks">{selected.members.map((member) => <label key={member.userId}><input type="checkbox" checked={selectedMemberIds.includes(member.userId)} onChange={() => toggleMember(member.userId)} />{member.name}</label>)}</div><MultiSeriesTrendChart series={series} /><div className="group-exercise-pr-list">{selected.members.map((member) => <div key={member.userId}><span>{member.name}</span><b>{recordValue(member.pr)}{secondaryValue(member.pr) && <small className="record-secondary-value">{secondaryValue(member.pr)}</small>}</b>{member.pr && <small>{formatDate(member.pr.achievedDate)} 최초 달성</small>}</div>)}</div></div>}</section>
}

export default GroupExerciseComparison
