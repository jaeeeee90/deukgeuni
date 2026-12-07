const colors = ['#6e9aff', '#f5a36c', '#72d6b0', '#d58cff', '#f47f9c', '#e6d36a']

function MultiSeriesTrendChart({ series }) {
  const points = [...new Set(series.flatMap((item) => item.trend.map((point) => point.date)))].sort()
  const values = series.flatMap((item) => item.trend.map((point) => point.value).filter((value) => value !== null && value !== undefined))
  const max = Math.max(...values, 0)
  if (!points.length) return <div className="statistics-empty-chart">선택한 종목의 기록이 없어요.</div>
  const width = Math.max(320, points.length * 55)
  const height = 180
  const x = (index) => points.length === 1 ? width / 2 : 22 + index * ((width - 44) / (points.length - 1))
  const y = (value) => max === 0 ? height - 25 : height - 25 - (value / max) * (height - 50)
  return <div className="multi-series-chart-wrap"><svg className="multi-series-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="회원별 운동 성장 추이 차트"><line x1="18" x2={width - 10} y1={height - 25} y2={height - 25} stroke="#33415d" />{series.map((item, seriesIndex) => { const byDate = new Map(item.trend.map((point) => [point.date, point.value])); const line = points.filter((date) => byDate.has(date)).map((date, index) => `${x(index)},${y(byDate.get(date))}`).join(' '); return line ? <polyline key={item.userId} points={line} fill="none" stroke={colors[seriesIndex % colors.length]} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" /> : null })}{points.map((date, index) => <text key={date} x={x(index)} y={height - 8} fill="#72819d" fontSize="8" textAnchor="middle">{date.slice(5).replace('-', '.')}</text>)}</svg><div className="multi-series-legend">{series.map((item, index) => <span key={item.userId}><i style={{ background: colors[index % colors.length] }} />{item.name}</span>)}</div><p className="statistics-chart-note">회원별 실제 기록이 있는 날짜만 선으로 연결했어요.</p></div>
}

export default MultiSeriesTrendChart
