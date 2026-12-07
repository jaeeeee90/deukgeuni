function StatisticsTabs({ activeTab, onChange }) {
  return <div className="statistics-tabs" role="tablist" aria-label="통계 유형">
    <button className={activeTab === 'personal' ? 'is-active' : ''} type="button" role="tab" aria-selected={activeTab === 'personal'} onClick={() => onChange('personal')}>개인 통계</button>
    <button className={activeTab === 'group' ? 'is-active' : ''} type="button" role="tab" aria-selected={activeTab === 'group'} onClick={() => onChange('group')}>그룹 통계</button>
  </div>
}

export default StatisticsTabs
