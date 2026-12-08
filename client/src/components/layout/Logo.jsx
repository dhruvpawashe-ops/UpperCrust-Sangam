// Sangam mark: two rivers meeting a third — the confluence the name means.
export default function Logo({ size = 40 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="15" fill="#241d12" stroke="#4a3c22" />
      <g fill="none" strokeLinecap="round" strokeWidth="4.5">
        <path d="M13 15c10 6 15 13 19 25" stroke="#d4a845" />
        <path d="M51 15c-10 6-15 13-19 25" stroke="#6fa597" />
        <path d="M32 11v29" stroke="#f3e3b5" />
        <path d="M32 40v13" stroke="#d4a845" strokeWidth="6" />
      </g>
    </svg>
  );
}
