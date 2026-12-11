// 앱 전체에서 쓰는 선(stroke) 아이콘 모음. 이모지 대신 사용해 OS마다 모양이 달라지지 않게 한다.
const P = (d) => <path d={d} />;
const C = (cx, cy, r) => <circle cx={cx} cy={cy} r={r} />;

const ICONS = {
  home: P('M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'),
  chart: P('M4 20V11M10 20V5M16 20v-6M22 20H2'),
  pill: <>{P('M10.5 20.5a5 5 0 0 1-7-7l7-7a5 5 0 0 1 7 7z')}{P('M8.5 8.5l7 7')}</>,
  users: (
    <>
      {P('M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2')}
      {C(9, 7, 4)}
      {P('M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75')}
    </>
  ),
  menu: P('M4 6h16M4 12h16M4 18h16'),
  steps: (
    <>
      {P('M8 3c1.7 0 3 2 3 5s-1 5-3 5-3-2-3-5 1.3-5 3-5z')}
      {P('M6 16h4v1.5a2 2 0 0 1-4 0z')}
      {P('M16 7c1.7 0 3 2 3 5s-1 5-3 5-3-2-3-5 1.3-5 3-5z')}
      {P('M14 20h4v.2a2 2 0 0 1-4 0z')}
    </>
  ),
  moon: P('M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z'),
  heart: P('M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7z'),
  pulse: P('M3 12h4l2-5 4 10 2-5h6'),
  droplet: P('M12 2.7 6.3 8.4a8 8 0 1 0 11.4 0z'),
  flame: P('M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.4-.5-2-1-3-1.1-2.1-.2-4 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.2.4-2.3 1-3.4.3 1.6 1.3 2.9 2.5 2.9z'),
  route: <>{P('M12 22s7-6.1 7-12a7 7 0 0 0-14 0c0 5.9 7 12 7 12z')}{C(12, 10, 2.5)}</>,
  camera: <>{P('M4 7h3l2-3h6l2 3h3a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1z')}{C(12, 13, 4)}</>,
  check: P('M20 6 9 17l-5-5'),
  chevronDown: P('m6 9 6 6 6-6'),
  chevronLeft: P('m15 18-6-6 6-6'),
  chevronRight: P('m9 18 6-6-6-6'),
  plus: P('M12 5v14M5 12h14'),
  trash: P('M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6'),
  copy: (
    <>
      <rect x="8" y="8" width="13" height="13" rx="2" />
      {P('M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3')}
    </>
  ),
  alert: P('M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01'),
  shield: P('M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4'),
  sunrise: P('M12 2v6M4.9 10.9l1.4 1.4M2 18h2M20 18h2M17.7 12.3l1.4-1.4M22 22H2M8 6l4-4 4 4M16 18a4 4 0 0 0-8 0'),
  sun: (
    <>
      {C(12, 12, 4)}
      {P('M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4')}
    </>
  ),
  sparkles: P('M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9zM19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z'),
  logout: P('M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9'),
  edit: P('M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z'),
  text: P('M4 7V4h16v3M9 20h6M12 4v16'),
  user: <>{C(12, 8, 4)}{P('M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1')}</>,
  x: P('M18 6 6 18M6 6l12 12'),
  info: <>{C(12, 12, 10)}{P('M12 16v-4M12 8h.01')}</>,
  refresh: P('M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5'),
  phone: <><rect x="5" y="2" width="14" height="20" rx="2" />{P('M12 18h.01')}</>,
};

function Icon({ name, size = 24, strokeWidth = 2, className, ...rest }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...rest}
    >
      {ICONS[name] || null}
    </svg>
  );
}

export default Icon;
