export function Rank({ value }: {value: number}) {
  if (value > 3) return <span className="rank">{value}</span>
  return <span className={`podium podium--${value}`}>
    <svg width="29" height="32" viewBox="0 0 30 34" fill="none" aria-hidden="true">
      <path d="m8 19-3 13 6-3 3 4 2-11 2 11 3-4 5 3-4-14" fill="var(--ribbon)" />
      <path d="m15 1 4 1.6 4 .6 2.4 3.5 2.2 3.4-.5 4.3-.5 4-3.1 2.9-3 2.7-4.4.3-4.1.2-3.5-2.1-3.6-2.2-1.3-4-1.2-4L4 8.5l2-3.6 4.4-2Z" fill="var(--medal)"/>
      <circle cx="15" cy="13" r="9.4" stroke="white" strokeOpacity=".72" strokeWidth="1.25" />
    </svg>
    <b>{value}</b>
  </span>
}
