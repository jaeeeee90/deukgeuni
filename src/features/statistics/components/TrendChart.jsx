import { useMemo } from 'react'
import { getTrendStep, selectTrendValue } from '../statisticsViewData.js'
import { formatDuration, formatNumber } from '../statisticsFormatters.js'

function bucketKey(date, step) {
  if (step === 'month') return date.slice(0, 7)
  if (step === 'week') {
    const source = new Date(`${date}T00:00:00Z`)
    const day = (source.getUTCDay() + 6) % 7
    source.setUTCDate(source.getUTCDate() - day)
    return source.toISOString().slice(0, 10)
  }
  return date
}

function aggregateValue(values, metric) {
  const valid = values.filter((value) => value !== null && value !== undefined)
  if (!valid.length) return null
  return metric.startsWith('max') ? Math.max(...valid) : metric === 'averageSpeedKmh' ? valid.reduce((sum, value) => sum + value, 0) / valid.length : valid.reduce((sum, value) => sum + value, 0)
}

function displayValue(value, metric, unit) {
  if (value === null || value === undefined) return '기록 없음'
  if (metric === 'totalDurationSeconds' || metric === 'maxDurationSeconds') return formatDuration(value)
  return `${formatNumber(value, 1)}${unit}`
}

function TrendChart({ points, metric, period, unit = '' }) {
  const chartPoints = useMemo(() => {
    const step = getTrendStep(period)
    const groups = new Map()
    points.forEach((point) => {
      const key = bucketKey(point.date, step)
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(point)
    })
    return [...groups.entries()].map(([date, values]) => ({ date, value: aggregateValue(values.map((point) => selectTrendValue(point, metric)), metric), hasRecord: values.length > 0 }))
  }, [metric, period, points])
  const max = Math.max(...chartPoints.map((point) => point.value ?? 0), 0)

  if (!chartPoints.length) return <div className="statistics-empty-chart">선택한 기간에 기록이 없어요.</div>
  return <div className="trend-chart" role="img" aria-label="운동량 추이 차트">
    <div className="trend-chart__bars">{chartPoints.map((point) => <div className={`trend-bar${point.value === null ? ' is-empty' : ''}`} key={point.date}><span className="trend-bar__value">{displayValue(point.value, metric, unit)}</span><div className="trend-bar__track"><i style={{ height: point.value === null || max === 0 ? '0%' : `${Math.max(8, point.value / max * 100)}%` }} /></div><small>{point.date.slice(5).replace('-', '.')}</small></div>)}</div>
    <p className="statistics-chart-note">기록이 없는 날짜는 임의로 0으로 보간하지 않았어요.</p>
  </div>
}

export default TrendChart
