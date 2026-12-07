import { formatDate, formatDistance, formatDuration, formatNumber, formatReps, formatWeight } from '../statisticsFormatters.js'

function recordValue(record) {
  if (!record) return '-'
  if (record.metric === 'weight') return formatWeight(record.value)
  if (record.metric === 'reps') return formatReps(record.value)
  if (record.metric === 'durationSeconds') return formatDuration(record.value)
  if (record.metric === 'distanceKm') return formatDistance(record.value)
  return formatNumber(record.value)
}

function secondaryValue(record) {
  return record?.metric === 'distanceKm' && record.maxDurationMinutes ? `최장 시간 ${formatDuration(record.maxDurationMinutes * 60)}` : null
}

function PersonalRecords({ records }) {
  return <section className="statistics-section" aria-labelledby="personal-records-heading">
    <div className="statistics-section-heading"><div><p className="statistics-kicker">PERSONAL RECORDS</p><h2 id="personal-records-heading">개인 최고 기록</h2></div><span className="statistics-section-total">전체 기간</span></div>
    {records.length ? <div className="record-list">{records.map((record, index) => <div className="record-row" key={`${record.metric}-${record.achievedDate}-${index}`}><div><strong>{record.exerciseName ?? '운동 종목'}</strong><small>{record.recordingMethod}</small></div><b>{recordValue(record)}{secondaryValue(record) && <small className="record-secondary-value">{secondaryValue(record)}</small>}</b><span>{formatDate(record.achievedDate)} 달성</span></div>)}</div> : <div className="statistics-empty">아직 개인 최고 기록이 없어요.</div>}
  </section>
}

export default PersonalRecords
