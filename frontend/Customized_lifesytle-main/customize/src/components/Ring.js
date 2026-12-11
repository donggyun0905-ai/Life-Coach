// 목표 대비 진행률 링
function Ring({ value, goal, color = 'var(--brand)', children }) {
  const pct = goal && value != null ? Math.min(value / goal, 1) : 0;
  const r = 42;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" role="img" aria-label={`목표의 ${Math.round(pct * 100)}%`}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} fill="none" stroke="var(--surface-2)" strokeWidth="10" />
        <circle
          cx="50"
          cy="50"
          r={r}
          fill="none"
          stroke={color}
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={`${c * pct} ${c}`}
          style={{ transition: 'stroke-dasharray .6s ease' }}
        />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}

export default Ring;
