import { useEffect, useMemo, useState } from 'react'
import { useSessionState } from '../../hooks/useSessionState.js'
import { createStatisticsRefresh, restoreStatisticsBaseDate, statisticsLoadFailure, statisticsRefreshError } from './statisticsRefresh.js'
import { supabase } from '../../lib/supabaseClient.js'
import { getPeriodRange } from './statisticsDates.js'
import { fetchStatisticsData } from './statisticsData.js'
import { getGroupStatistics, getPersonalStatistics } from './statisticsSelectors.js'

const emptyData = { entries: [], sets: [], rooms: [], members: [] }

export function useStatisticsStore(user, options = {}) {
  const userId = user?.id ?? null
  const sessionKey = `statistics:${userId ?? 'anonymous'}`
  const [tab, setTab] = useSessionState(`${sessionKey}:tab`, options.tab ?? 'personal')
  const [period, setPeriod] = useSessionState(`${sessionKey}:period`, options.period ?? '1m')
  const [roomId, setRoomId] = useSessionState(`${sessionKey}:roomId`, options.roomId ?? null)
  const [baseDate, setBaseDate] = useSessionState(`${sessionKey}:baseDate`, () => options.baseDate ?? new Date().toISOString())
  const [state, setState] = useState({ data: emptyData, allTimeData: emptyData, loading: Boolean(userId), error: null, loadedKey: null })
  const cacheScope = useMemo(() => ({ userId, cache: new Map() }), [userId])
  const cache = cacheScope.cache
  const range = useMemo(() => getPeriodRange(period, restoreStatisticsBaseDate(baseDate)), [period, baseDate])
  const key = `${userId ?? 'anonymous'}:${tab}:${period}:${roomId ?? 'all'}:${range.startDate ?? 'start'}:${range.endDate}`

  const resource = useMemo(() => createStatisticsRefresh({
    cache,
    key,
    fetch: async () => {
      if (!userId || !supabase) return { data: emptyData, allTimeData: emptyData }
      const scope = tab === 'group' ? 'group' : 'personal'
      const data = await fetchStatisticsData({ supabase, userId, roomId: roomId ?? null, startDate: range.startDate, endDate: range.endDate, scope })
      const allTimeData = scope === 'personal' && period !== 'all'
        ? await fetchStatisticsData({ supabase, userId, roomId: roomId ?? null, scope })
        : data
      return { data, allTimeData }
    },
    onStart: () => setState((current) => ({ ...current, loading: true, error: null })),
    onSuccess: ({ data, allTimeData }) => setState({ data, allTimeData, loading: false, error: null, loadedKey: key }),
    onError: () => setState((current) => statisticsLoadFailure(current, statisticsRefreshError)),
  }), [cache, key, period, range.endDate, range.startDate, roomId, tab, userId])

  useEffect(() => {
    resource.activate()
    const timeoutId = setTimeout(() => { void resource.load() }, 0)
    return () => {
      clearTimeout(timeoutId)
      resource.dispose()
    }
  }, [resource])

  const visibleData = state.loadedKey === key ? state.data : emptyData
  const visibleAllTimeData = state.loadedKey === key ? state.allTimeData : emptyData
  const personal = useMemo(() => getPersonalStatistics(visibleData, { userId, roomId: roomId ?? undefined, startDate: range.startDate, endDate: range.endDate, today: range.endDate }), [range.endDate, range.startDate, roomId, userId, visibleData])
  const personalAllTime = useMemo(() => getPersonalStatistics(visibleAllTimeData, { userId, roomId: roomId ?? undefined, today: range.endDate }), [range.endDate, roomId, userId, visibleAllTimeData])
  const group = useMemo(() => roomId ? getGroupStatistics(visibleData, { roomId, startDate: range.startDate, endDate: range.endDate }) : null, [range.endDate, range.startDate, roomId, visibleData])

  return {
    actions: { load: resource.load, setBaseDate, setPeriod, setRoomId, setTab },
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
    sessionKey,
    tab,
    userId,
  }
}
