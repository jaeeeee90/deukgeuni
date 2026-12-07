import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../../lib/supabaseClient.js'
import { getPeriodRange } from './statisticsDates.js'
import { fetchStatisticsData } from './statisticsData.js'
import { getGroupStatistics, getPersonalStatistics } from './statisticsSelectors.js'

const emptyData = { entries: [], sets: [], rooms: [], members: [] }

export function useStatisticsStore(user, options = {}) {
  const userId = user?.id ?? null
  const [tab, setTab] = useState(options.tab ?? 'personal')
  const [period, setPeriod] = useState(options.period ?? '1m')
  const [roomId, setRoomId] = useState(options.roomId ?? null)
  const [baseDate, setBaseDate] = useState(options.baseDate ?? new Date())
  const [state, setState] = useState({ data: emptyData, allTimeData: emptyData, loading: Boolean(userId), error: null, loadedKey: null })
  const requestId = useRef(0)
  const cache = useRef(new Map())
  const range = useMemo(() => getPeriodRange(period, baseDate), [period, baseDate])
  const key = `${userId ?? 'anonymous'}:${tab}:${period}:${roomId ?? 'all'}:${range.startDate ?? 'start'}:${range.endDate}`

  const load = useCallback(async ({ force = false } = {}) => {
    if (!userId || !supabase) {
      setState({ data: emptyData, allTimeData: emptyData, loading: false, error: null, loadedKey: null })
      cache.current.clear()
      return { data: emptyData, error: null }
    }
    if (!force && cache.current.has(key)) {
      const cached = cache.current.get(key)
      setState({ data: cached.data, allTimeData: cached.allTimeData, loading: false, error: null, loadedKey: key })
      return { data: cached.data, allTimeData: cached.allTimeData, error: null }
    }
    const currentRequestId = requestId.current + 1
    requestId.current = currentRequestId
    setState((current) => ({ ...current, loading: true, error: null }))
    try {
      const scope = tab === 'group' ? 'group' : 'personal'
      const data = await fetchStatisticsData({ supabase, userId, roomId: tab === 'group' ? roomId : roomId ?? null, startDate: range.startDate, endDate: range.endDate, scope })
      const allTimeData = scope === 'personal' && period !== 'all'
        ? await fetchStatisticsData({ supabase, userId, roomId: roomId ?? null, scope })
        : data
      if (currentRequestId !== requestId.current) return { data: null, error: null, stale: true }
      cache.current.set(key, { data, allTimeData })
      setState({ data, allTimeData, loading: false, error: null, loadedKey: key })
      return { data, allTimeData, error: null }
    } catch (error) {
      if (currentRequestId !== requestId.current) return { data: null, error: null, stale: true }
      const message = '통계 데이터를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'
      setState((current) => ({ ...current, loading: false, error: message, loadedKey: null }))
      return { data: null, error: message, cause: error }
    }
  }, [key, period, range.endDate, range.startDate, roomId, tab, userId])

  useEffect(() => {
    cache.current.clear()
    requestId.current += 1
  }, [userId])

  useEffect(() => {
    const timeoutId = setTimeout(() => { void load() }, 0)
    return () => clearTimeout(timeoutId)
  }, [load])

  const visibleData = state.loadedKey === key ? state.data : emptyData
  const visibleAllTimeData = state.loadedKey === key ? state.allTimeData : emptyData
  const personal = useMemo(() => getPersonalStatistics(visibleData, { userId, roomId: roomId ?? undefined, startDate: range.startDate, endDate: range.endDate, today: range.endDate }), [range.endDate, range.startDate, roomId, userId, visibleData])
  const personalAllTime = useMemo(() => getPersonalStatistics(visibleAllTimeData, { userId, roomId: roomId ?? undefined, today: range.endDate }), [range.endDate, roomId, userId, visibleAllTimeData])
  const group = useMemo(() => roomId ? getGroupStatistics(visibleData, { roomId, startDate: range.startDate, endDate: range.endDate }) : null, [range.endDate, range.startDate, roomId, visibleData])

  return {
    actions: { load, setBaseDate, setPeriod, setRoomId, setTab },
    baseDate,
    error: state.error,
    group,
    loading: state.loading,
    period,
    personal,
    personalAllTime,
    range,
    roomId,
    rooms: visibleData.rooms,
    tab,
  }
}
