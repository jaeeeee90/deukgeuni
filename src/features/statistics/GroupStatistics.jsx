import { formatDistance, formatDuration, formatNumber, formatWeight } from './statisticsFormatters.js'
import StatSummaryCard from './components/StatSummaryCard.jsx'
import GroupWorkoutCalendar from './components/GroupWorkoutCalendar.jsx'
import GroupMemberComparison from './components/GroupMemberComparison.jsx'
import GroupExerciseComparison from './components/GroupExerciseComparison.jsx'
import AiWorkoutReport from './components/AiWorkoutReport.jsx'

function GroupStatistics({ stats, currentUserId }) {
  const { group, period, range } = stats
  const members = group.members
  const metrics = members.reduce((total, member) => {
    total.volume += member.metrics['weight-reps'].volume
    total.reps += member.metrics['weight-reps'].totalReps + member.metrics.reps.totalReps
    total.seconds += member.metrics.duration.totalDurationSeconds + member.metrics['duration-distance'].totalDurationMinutes * 60
    total.distance += member.metrics['duration-distance'].totalDistanceKm
    return total
  }, { volume: 0, reps: 0, seconds: 0, distance: 0 })
  return <div className="group-statistics">
    <AiWorkoutReport key={`${stats.sessionKey}:group:${stats.roomId}:${range.startDate ?? 'all'}:${range.endDate}`} scope="group" roomId={stats.roomId} range={range} userId={currentUserId} />
    <p className="group-statistics-note">같은 날짜에 기록한 회원을 함께 운동한 날로 계산해요. 실제 운동 시간이 같다는 의미는 아니에요.</p>
    <section className="statistics-summary-grid" aria-label="그룹 운동 요약"><StatSummaryCard label="그룹 운동 일수" value={`${formatNumber(group.summary.groupWorkoutDays, 0)}일`} /><StatSummaryCard label="함께 운동한 일수" value={`${formatNumber(group.summary.togetherDays, 0)}일`} /><StatSummaryCard label="전체 운동 세트" value={`${formatNumber(group.summary.setCount, 0)}세트`} /><StatSummaryCard label="중량 볼륨" value={formatWeight(metrics.volume)} /></section>
    {(metrics.reps > 0 || metrics.seconds > 0 || metrics.distance > 0) && <section className="statistics-mini-metrics" aria-label="그룹 기록 방식별 운동량"><div><span>총 반복</span><b>{formatNumber(metrics.reps, 0)}회</b></div><div><span>총 운동 시간</span><b>{formatDuration(metrics.seconds)}</b></div><div><span>총 운동 거리</span><b>{formatDistance(metrics.distance)}</b></div></section>}
    <GroupWorkoutCalendar sessionKey={`${stats.sessionKey}:group:${stats.roomId}`} activeDates={group.calendar.map((item) => item.date)} dailyDetails={group.dailyDetails} initialDate={range.endDate} members={members} range={range} />
    <GroupMemberComparison sessionKey={`${stats.sessionKey}:group:${stats.roomId}`} currentUserId={currentUserId} members={members} />
    <GroupExerciseComparison sessionKey={`${stats.sessionKey}:group:${stats.roomId}`} exercises={group.exerciseProgress} period={period} />
  </div>
}

export default GroupStatistics
