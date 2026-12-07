import { formatNumber, formatPercent } from '../statisticsFormatters.js'

function VolumeBreakdown({ distribution }) {
  const items = Object.entries(distribution.byCategory).sort(([, first], [, second]) => second - first)
  return <section className="statistics-section" aria-labelledby="body-part-heading">
    <div className="statistics-section-heading"><div><p className="statistics-kicker">TRAINING BALANCE</p><h2 id="body-part-heading">자극 부위별 분포</h2></div><span className="statistics-section-total">총 {formatNumber(distribution.total, 0)}세트</span></div>
    <p className="statistics-help">운동 종목에 지정된 자극 부위를 기준으로 세트를 균등 배분했어요.</p>
    {items.length ? <div className="distribution-list">{items.map(([category, value]) => <div className="distribution-row" key={category}><div><span>{category}</span><b>{formatNumber(value, 1)}세트</b></div><div className="distribution-track"><i style={{ width: distribution.total ? `${value / distribution.total * 100}%` : '0%' }} /></div><small>{formatPercent(distribution.total ? value / distribution.total * 100 : 0)}</small></div>)}</div> : <div className="statistics-empty">아직 자극 부위별로 표시할 운동 기록이 없어요.</div>}
  </section>
}

export default VolumeBreakdown
