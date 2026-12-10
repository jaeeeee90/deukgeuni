import { useCallback } from 'react'
import RefreshButton from '../../components/RefreshButton.jsx'
import { useScreenRefresh } from '../../hooks/useScreenRefresh.js'
import { useScrollRestoration } from '../../hooks/useScrollRestoration.js'
import { useStatisticsStore } from './useStatisticsStore.js'
import StatisticsTabs from './StatisticsTabs.jsx'
import StatisticsFilters from './StatisticsFilters.jsx'
import PersonalStatistics from './PersonalStatistics.jsx'
import GroupStatistics from './GroupStatistics.jsx'
import './statistics.css'

function StatisticsPage({ authUser }) {
  const stats = useStatisticsStore(authUser)
  useScrollRestoration(`statistics:${authUser?.id ?? 'anonymous'}:scroll`, !stats.loading)
  const load = stats.actions.load
  const refreshData = useCallback(() => load({ force: true }), [load])
  const { refresh, refreshing, error: refreshError } = useScreenRefresh(refreshData)
  const changeTab = (nextTab) => {
    if (nextTab === 'group' && !stats.roomId && stats.rooms[0]) stats.actions.setRoomId(stats.rooms[0].id)
    stats.actions.setTab(nextTab)
  }
  return <section className="page-section statistics-page" aria-labelledby="stats-heading">
    <header className="statistics-header">
      <p className="section-kicker">YOUR PROGRESS</p>
      <div className="page-heading-row"><h1 className="page-title" id="stats-heading">운동 통계</h1><RefreshButton onRefresh={refresh} refreshing={refreshing || stats.loading} /></div>
      <p className="page-description">실제로 기록한 운동을 기준으로 나의 변화를 확인해요.</p>
    </header>
    <StatisticsTabs activeTab={stats.tab} onChange={changeTab} />
    <StatisticsFilters allowAll={stats.tab === 'personal'} period={stats.period} roomId={stats.roomId} rooms={stats.rooms} onPeriodChange={stats.actions.setPeriod} onRoomChange={stats.actions.setRoomId} />
    {stats.loading && <p className="statistics-status" role="status">운동 기록을 불러오고 있어요.</p>}
    {(stats.error || refreshError) && <div className="statistics-error" role="alert"><span>{stats.error || refreshError}</span><button type="button" onClick={refresh}>다시 시도</button></div>}
    {!stats.error && stats.rooms.length === 0 && !stats.loading && <div className="statistics-empty statistics-empty--page"><strong>조회할 수 있는 운동방이 없어요.</strong><span>운동방에 참여한 뒤 운동 기록을 남겨 보세요.</span></div>}
    {stats.tab === 'personal' && stats.rooms.length > 0 && <PersonalStatistics stats={stats} />}
    {stats.tab === 'group' && stats.group && stats.rooms.length > 0 && <GroupStatistics currentUserId={authUser?.id} stats={stats} />}
  </section>
}

export default StatisticsPage
