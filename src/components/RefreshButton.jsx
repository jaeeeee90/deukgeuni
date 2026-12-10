import './RefreshButton.css'

export default function RefreshButton({ onRefresh, refreshing = false, disabled = false, title = '새로고침' }) {
  return <button className={`refresh-button${refreshing ? ' is-refreshing' : ''}`} type="button" title={title} aria-label={title} aria-busy={refreshing} disabled={disabled || refreshing} onClick={() => { void onRefresh?.() }}>
    <svg aria-hidden="true" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20 7v5h-5" /><path d="M4 17v-5h5" /><path d="M6.1 7a7 7 0 0 1 11.55-2L20 8M4 16l2.35 3A7 7 0 0 0 17.9 17" /></svg>
  </button>
}
