export function formatNumber(value, maximumFractionDigits = 1) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return '-'
  return new Intl.NumberFormat('ko-KR', { maximumFractionDigits }).format(Number(value))
}

export function formatWeight(value) {
  return value === null || value === undefined ? '-' : `${formatNumber(value, 2)}kg`
}

export function formatReps(value) {
  return value === null || value === undefined ? '-' : `${formatNumber(value, 0)}회`
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '-'
  const totalSeconds = Math.max(0, Math.round(Number(seconds)))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const remainder = totalSeconds % 60
  if (hours) return `${hours}시간 ${minutes}분`
  if (minutes) return remainder ? `${minutes}분 ${remainder}초` : `${minutes}분`
  return `${remainder}초`
}

export function formatDistance(km) {
  return km === null || km === undefined ? '-' : `${formatNumber(km, 2)}km`
}

export function formatDate(dateKey) {
  if (!dateKey) return '-'
  const [year, month, day] = dateKey.split('-')
  return `${year}.${month}.${day}`
}

export function formatPercent(value) {
  return value === null || value === undefined ? '-' : `${formatNumber(value, 1)}%`
}
