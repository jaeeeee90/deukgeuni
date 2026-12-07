import { PERIOD_FILTERS } from './statisticsConstants.js'

function StatisticsFilters({ allowAll = true, period, roomId, rooms, onPeriodChange, onRoomChange }) {
  return <div className="statistics-filters">
    <label>
      <span>운동방</span>
      <select value={roomId ?? ''} onChange={(event) => onRoomChange(event.target.value || null)}>
        {allowAll && <option value="">전체 운동방</option>}
        {rooms.map((room) => <option key={room.id} value={room.id}>{room.name}</option>)}
      </select>
    </label>
    <label>
      <span>기간</span>
      <select value={period} onChange={(event) => onPeriodChange(event.target.value)}>
        {PERIOD_FILTERS.map((filter) => <option key={filter.id} value={filter.id}>{filter.label}</option>)}
      </select>
    </label>
  </div>
}

export default StatisticsFilters
