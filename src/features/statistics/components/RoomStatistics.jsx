import { formatDistance, formatDuration, formatNumber, formatWeight } from '../statisticsFormatters.js'

function RoomStatistics({ rooms }) {
  return <section className="statistics-section" aria-labelledby="room-statistics-heading">
    <div className="statistics-section-heading"><div><p className="statistics-kicker">BY WORKOUT ROOM</p><h2 id="room-statistics-heading">운동방별 통계</h2></div></div>
    {rooms.length ? <div className="room-statistics-list">{rooms.map((room) => <article className="room-statistics-row" key={room.roomId}><div><strong>{room.roomName}</strong><small>{room.workoutDays}일 운동 · {room.setCount}세트</small></div><div className="room-statistics-values"><span>{formatWeight(room.metrics['weight-reps'].volume)}</span>{room.metrics.reps.totalReps > 0 && <span>{formatNumber(room.metrics.reps.totalReps + room.metrics['weight-reps'].totalReps, 0)}회</span>}{room.metrics.duration.totalDurationSeconds > 0 && <span>{formatDuration(room.metrics.duration.totalDurationSeconds)}</span>}{room.metrics['duration-distance'].totalDistanceKm > 0 && <span>{formatDistance(room.metrics['duration-distance'].totalDistanceKm)}</span>}</div></article>)}</div> : <div className="statistics-empty">접근할 수 있는 운동방이 없어요.</div>}
  </section>
}

export default RoomStatistics
