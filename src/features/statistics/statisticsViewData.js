const METRIC_OPTIONS = {
  'weight-reps': [
    { id: 'maxWeight', label: '최대 중량', unit: 'kg' },
    { id: 'maxReps', label: '최대 반복', unit: '회' },
    { id: 'totalReps', label: '총 반복', unit: '회' },
    { id: 'volume', label: '총 볼륨', unit: 'kg' },
    { id: 'setCount', label: '세트 수', unit: '세트' },
  ],
  reps: [
    { id: 'maxReps', label: '최대 반복', unit: '회' },
    { id: 'totalReps', label: '총 반복', unit: '회' },
    { id: 'setCount', label: '세트 수', unit: '세트' },
  ],
  duration: [
    { id: 'maxDurationSeconds', label: '최대 운동 시간', unit: '시간' },
    { id: 'totalDurationSeconds', label: '총 운동 시간', unit: '시간' },
    { id: 'setCount', label: '세트 수', unit: '세트' },
  ],
  'duration-distance': [
    { id: 'totalDistanceKm', label: '운동 거리', unit: 'km' },
    { id: 'totalDurationMinutes', label: '운동 시간', unit: '분' },
    { id: 'averageSpeedKmh', label: '평균 속도', unit: 'km/h' },
    { id: 'recordCount', label: '기록 수', unit: '회' },
  ],
}

export function getWeeklyAverageDays(workoutDays, startDate, endDate) {
  if (!startDate || !endDate) return 0
  const start = new Date(`${startDate}T00:00:00Z`)
  const end = new Date(`${endDate}T00:00:00Z`)
  const days = Math.floor((end - start) / 86400000) + 1
  return days > 0 ? Number((workoutDays / (days / 7)).toFixed(1)) : 0
}

export function getTrendStep(period) {
  if (period === '3m') return 'week'
  if (period === '1y') return 'month'
  return 'day'
}

export function getTrendMetricOptions(recordingMethod) {
  return METRIC_OPTIONS[recordingMethod] ?? []
}

export function selectTrendValue(point, metric) {
  const methodMetrics = Object.values(point?.metrics ?? {})
  if (metric === 'totalReps') return methodMetrics.reduce((sum, metrics) => sum + (metrics?.totalReps ?? 0), 0) || null
  if (metric === 'setCount') return methodMetrics.reduce((sum, metrics) => sum + (metrics?.setCount ?? metrics?.recordCount ?? 0), 0) || null
  if (metric === 'totalDurationSeconds') {
    const seconds = methodMetrics.reduce((sum, metrics) => sum + (metrics?.totalDurationSeconds ?? 0) + ((metrics?.totalDurationMinutes ?? 0) * 60), 0)
    return seconds || null
  }
  for (const metrics of methodMetrics) {
    if (metrics && Object.prototype.hasOwnProperty.call(metrics, metric)) {
      const value = metrics[metric]
      return value === undefined || value === null || Number.isNaN(value) ? null : value
    }
  }
  return null
}

export function getMetricDisplayValue(value, unit, formatters) {
  if (value === null || value === undefined) return '-'
  if (unit === 'kg') return formatters.formatWeight(value)
  if (unit === '회' || unit === '세트') return `${formatters.formatNumber(value, 0)}${unit}`
  if (unit === '시간') return formatters.formatDuration(value)
  if (unit === '분') return `${formatters.formatNumber(value, 1)}분`
  if (unit === 'km') return formatters.formatDistance(value)
  if (unit === 'km/h') return `${formatters.formatNumber(value, 1)}km/h`
  return formatters.formatNumber(value)
}

export { METRIC_OPTIONS }
