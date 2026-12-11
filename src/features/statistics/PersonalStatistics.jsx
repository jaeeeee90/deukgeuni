import { useMemo } from 'react'
import { useSessionState } from '../../hooks/useSessionState.js'
import { formatDistance, formatDuration, formatNumber, formatWeight } from './statisticsFormatters.js'
import { getWeeklyAverageDays } from './statisticsViewData.js'
import StatSummaryCard from './components/StatSummaryCard.jsx'
import WorkoutCalendar from './components/WorkoutCalendar.jsx'
import TrendChart from './components/TrendChart.jsx'
import VolumeBreakdown from './components/VolumeBreakdown.jsx'
import ExerciseProgressCard from './components/ExerciseProgressCard.jsx'
import PersonalRecords from './components/PersonalRecords.jsx'
import RoomStatistics from './components/RoomStatistics.jsx'
import AiWorkoutReport from './components/AiWorkoutReport.jsx'

function getOverallMetricOptions(metrics) {
  const options = [{ id: 'setCount', label: '세트 수', unit: '세트' }]
  if (metrics['weight-reps'].volume > 0) options.push({ id: 'volume', label: '중량 볼륨', unit: 'kg' })
  if (metrics['weight-reps'].totalReps + metrics.reps.totalReps > 0) options.push({ id: 'totalReps', label: '총 반복', unit: '회' })
  if (metrics.duration.totalDurationSeconds + metrics['duration-distance'].totalDurationMinutes > 0) options.push({ id: 'totalDurationSeconds', label: '운동 시간', unit: '시간' })
  if (metrics['duration-distance'].totalDistanceKm > 0) options.push({ id: 'totalDistanceKm', label: '운동 거리', unit: 'km' })
  return options
}

function PersonalStatistics({ stats }) {
  const { personal, personalAllTime, period, range } = stats
  const [trendMetric, setTrendMetric] = useSessionState(`${stats.sessionKey}:personal:trendMetric`, 'setCount')
  const metricOptions = useMemo(() => getOverallMetricOptions(personal.summary.metrics), [personal.summary.metrics])
  const selectedMetric = metricOptions.some((item) => item.id === trendMetric) ? trendMetric : metricOptions[0].id
  const selectedMetricOption = metricOptions.find((item) => item.id === selectedMetric)
  const metrics = personal.summary.metrics
  const weeklyAverage = getWeeklyAverageDays(personal.summary.workoutDays, range.startDate ?? personal.calendarDates[0], range.endDate)
  const totalReps = metrics['weight-reps'].totalReps + metrics.reps.totalReps
  const totalDurationSeconds = metrics.duration.totalDurationSeconds + metrics['duration-distance'].totalDurationMinutes * 60
  const totalDistance = metrics['duration-distance'].totalDistanceKm

  return <div className="personal-statistics" aria-busy={stats.loading}>
    <AiWorkoutReport key={`${stats.sessionKey}:personal:${stats.roomId ?? 'all'}:${range.startDate ?? 'all'}:${range.endDate}`} scope="personal" roomId={stats.roomId} range={range} userId={stats.userId} />
    <section className="statistics-summary-grid" aria-label="운동 요약">
      <StatSummaryCard label="운동 일수" value={`${formatNumber(personal.summary.workoutDays, 0)}일`} />
      <StatSummaryCard label="총 운동 세트" value={`${formatNumber(personal.summary.setCount, 0)}세트`} />
      <StatSummaryCard label="중량 볼륨" value={formatWeight(metrics['weight-reps'].volume)} detail="무게·횟수 기록 기준" />
      <StatSummaryCard label="주간 평균" value={`${formatNumber(weeklyAverage, 1)}일`} detail="선택 기간 기준" />
    </section>
    {(totalReps > 0 || totalDurationSeconds > 0 || totalDistance > 0) && <section className="statistics-mini-metrics" aria-label="기록 방식별 운동량"><div><span>총 반복</span><b>{formatNumber(totalReps, 0)}회</b></div><div><span>총 운동 시간</span><b>{formatDuration(totalDurationSeconds)}</b></div><div><span>총 운동 거리</span><b>{formatDistance(totalDistance)}</b></div></section>}
    <WorkoutCalendar sessionKey={`${stats.sessionKey}:personal`} activeDates={personal.calendarDates} dailyDetails={personal.dailyDetails} initialDate={range.endDate} range={range} />
    <section className="statistics-section" aria-labelledby="trend-heading"><div className="statistics-section-heading"><div><p className="statistics-kicker">WORKOUT TREND</p><h2 id="trend-heading">운동량 추이</h2></div><select className="statistics-inline-select" value={selectedMetric} onChange={(event) => setTrendMetric(event.target.value)} aria-label="운동량 추이 지표">{metricOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</select></div><TrendChart metric={selectedMetric} period={period} points={personal.setTrend} unit={selectedMetricOption?.unit === '시간' ? '' : selectedMetricOption?.unit} /></section>
    <VolumeBreakdown distribution={personal.bodyPartDistribution} />
    <ExerciseProgressCard sessionKey={`${stats.sessionKey}:personal`} period={period} progress={personal.exerciseProgress} />
    <section className="statistics-streak-grid" aria-label="연속 운동 기록"><StatSummaryCard label="현재 연속 운동" value={`${formatNumber(personalAllTime.streaks.current, 0)}일`} detail="전체 기간 기준" /><StatSummaryCard label="최장 연속 운동" value={`${formatNumber(personalAllTime.streaks.longest, 0)}일`} detail="전체 기간 기준" /></section>
    <PersonalRecords records={personalAllTime.prs} />
    {!stats.roomId && <RoomStatistics rooms={personal.roomStats} />}
  </div>
}

export default PersonalStatistics
