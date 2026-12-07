function StatSummaryCard({ label, value, detail }) {
  return <article className="statistics-summary-card">
    <span>{label}</span>
    <strong>{value}</strong>
    {detail && <small>{detail}</small>}
  </article>
}

export default StatSummaryCard
