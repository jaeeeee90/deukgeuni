import { useMemo } from 'react'
import { useSessionState } from '../../../hooks/useSessionState.js'
import { getMetricDisplayValue, getTrendMetricOptions } from '../statisticsViewData.js'
import { formatDate, formatNumber } from '../statisticsFormatters.js'
import TrendChart from './TrendChart.jsx'

function ExerciseProgressCard({ progress, period, sessionKey }) {
  const [query, setQuery] = useSessionState(`${sessionKey}:exercise:query`, '')
  const [selectedKey, setSelectedKey] = useSessionState(`${sessionKey}:exercise:selected`, progress[0]?.key ?? '')
  const selected = progress.find((item) => item.key === selectedKey) ?? progress[0]
  const options = useMemo(() => progress.filter((item) => item.exerciseName.toLocaleLowerCase('ko').includes(query.trim().toLocaleLowerCase('ko'))), [progress, query])
  const [metric, setMetric] = useSessionState(`${sessionKey}:exercise:metric`, selected ? getTrendMetricOptions(selected.recordingMethod)[0]?.id : '')
  const metricOptions = selected ? getTrendMetricOptions(selected.recordingMethod) : []
  const currentMetric = metricOptions.some((item) => item.id === metric) ? metric : metricOptions[0]?.id

  if (!progress.length) return <section className="statistics-section"><div className="statistics-section-heading"><div><p className="statistics-kicker">PROGRESS</p><h2>종목별 성장 추이</h2></div></div><div className="statistics-empty">아직 종목별 성장 추이를 표시할 기록이 없어요.</div></section>
  return <section className="statistics-section" aria-labelledby="exercise-progress-heading">
    <div className="statistics-section-heading"><div><p className="statistics-kicker">PROGRESS</p><h2 id="exercise-progress-heading">종목별 성장 추이</h2></div></div>
    <label className="statistics-search"><span>운동 종목 검색</span><input value={query} placeholder="운동 이름 검색" onChange={(event) => setQuery(event.target.value)} /></label>
    <div className="exercise-choice-list statistics-exercise-list">{options.map((item) => <button className={item.key === selected?.key ? 'is-selected' : ''} key={item.key} type="button" onClick={() => { setSelectedKey(item.key); setMetric(getTrendMetricOptions(item.recordingMethod)[0]?.id ?? '') }}>{item.exerciseName}<small>{item.recordingMethod}</small></button>)}</div>
    {selected && <div className="exercise-progress-detail"><div className="exercise-progress-heading"><div><strong>{selected.exerciseName}</strong><span>{selected.recordingMethod}</span></div><select value={currentMetric} onChange={(event) => setMetric(event.target.value)} aria-label="성장 지표 선택">{metricOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></div><TrendChart metric={currentMetric} period={period} points={selected.trend} unit={metricOptions.find((item) => item.id === currentMetric)?.unit === '시간' ? '' : metricOptions.find((item) => item.id === currentMetric)?.unit} /><div className="progress-record-list">{selected.trend.map((point) => <div key={point.date}><span>{formatDate(point.date)}</span><b>{getMetricDisplayValue(point.metrics[selected.recordingMethod]?.[currentMetric] ?? null, metricOptions.find((item) => item.id === currentMetric)?.unit, { formatNumber, formatDuration: (value) => `${formatNumber(value / 60, 1)}분`, formatWeight: (value) => `${formatNumber(value, 1)}kg`, formatDistance: (value) => `${formatNumber(value, 1)}km` })}</b></div>)}</div></div>}
  </section>
}

export default ExerciseProgressCard
