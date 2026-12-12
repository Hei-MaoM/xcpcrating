const paths = {
  moon: 'M20.8 14.1A9 9 0 0 1 9.9 3.2a9.1 9.1 0 1 0 10.9 10.9Z',
  sun: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5',
  school: 'M2 9h20L12 3 2 9ZM5 12v6m5-6v6m4-6v6m5-6v6M2 21h20',
  calendar: 'M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m-7 3h2',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0M12 7v5l3.5 2',
  trophy: 'M6.5 4h11v5c0 5-2.7 7-5.5 7s-5.5-2-5.5-7zM6 6H2c0 4 1.6 6 5.3 6M18 6h4c0 4-1.6 6-5.3 6M12 16v4m-4 1h8',
  down: 'M12 4v16m-6-6 6 6 6-6',
  arrow: 'M4 12h16m-6-6 6 6-6 6',
  users: 'M16 20v-1.5c0-3-2.5-4.5-7-4.5s-7 1.5-7 4.5V20M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M17 4a3.5 3.5 0 0 1 0 7m1 3q4 1 4 5',
}
export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>
}
