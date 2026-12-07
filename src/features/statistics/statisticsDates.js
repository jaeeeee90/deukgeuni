function toDateKey(value) {
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
  }
  throw new RangeError('기준일은 YYYY-MM-DD 또는 유효한 Date여야 합니다.')
}

function utcDate(dateKey) {
  const [year, month, day] = dateKey.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1, day))
}

function formatDate(date) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`
}

export function shiftDateKey(dateKey, days) {
  const date = utcDate(toDateKey(dateKey))
  date.setUTCDate(date.getUTCDate() + days)
  return formatDate(date)
}

export function subtractCalendarMonths(dateKey, months) {
  const date = utcDate(toDateKey(dateKey))
  const originalDay = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - months)
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate()
  date.setUTCDate(Math.min(originalDay, lastDay))
  return formatDate(date)
}

export function getPeriodRange(period, baseDate = new Date()) {
  const endDate = toDateKey(baseDate)
  if (period === 'all') return { startDate: null, endDate }
  if (period === '7d') return { startDate: shiftDateKey(endDate, -6), endDate }
  if (period === '1m' || period === '3m' || period === '1y') {
    const months = period === '1m' ? 1 : period === '3m' ? 3 : 12
    return { startDate: subtractCalendarMonths(endDate, months), endDate }
  }
  throw new RangeError(`지원하지 않는 기간 필터입니다: ${period}`)
}

export function isDateInRange(date, range = {}) {
  return (!range.startDate || date >= range.startDate) && (!range.endDate || date <= range.endDate)
}

export function getMonthKey(value = new Date()) {
  const dateKey = toDateKey(value)
  return dateKey.slice(0, 7)
}

export function createMonthCalendar(month = getMonthKey(), activeDates = [], range = {}) {
  const monthKey = /^\d{4}-\d{2}$/.test(month) ? month : getMonthKey(month)
  const [year, monthNumber] = monthKey.split('-').map(Number)
  const first = new Date(Date.UTC(year, monthNumber - 1, 1))
  const last = new Date(Date.UTC(year, monthNumber, 0))
  const leadingDays = (first.getUTCDay() + 6) % 7
  const totalCells = Math.ceil((leadingDays + last.getUTCDate()) / 7) * 7
  const active = new Set(activeDates)
  const days = []
  for (let index = 0; index < totalCells; index += 1) {
    const date = new Date(Date.UTC(year, monthNumber - 1, index - leadingDays + 1))
    const dateKey = formatDate(date)
    days.push({
      date: dateKey,
      day: date.getUTCDate(),
      currentMonth: date.getUTCMonth() === monthNumber - 1,
      inRange: isDateInRange(dateKey, range),
      hasWorkout: active.has(dateKey),
    })
  }
  return Array.from({ length: totalCells / 7 }, (_, index) => days.slice(index * 7, index * 7 + 7))
}

export function calculateStreakDates(dates) {
  return [...new Set(dates)].sort()
}

export { toDateKey }
