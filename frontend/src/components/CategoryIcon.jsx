export function AppiTripLogo({ dark = false }) {
  return (
    <span className={`brand-logo ${dark ? 'dark' : 'light'}`}>
      <span className="brand-main">appi</span>
      <span className="brand-pill">trip</span>
    </span>
  );
}

const ICONS = {
  flights: (
    <path d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5Z" />
  ),
  hotels: (
    <path d="M3 21h18v-2H3v2Zm2-4h14V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v12Zm3-9h2v2H8V8Zm0 4h2v2H8v-2Zm6-4h2v2h-2V8Zm0 4h2v2h-2v-2Z" />
  ),
  villas: (
    <path d="M12 3 2 12h3v8h6v-5h2v5h6v-8h3L12 3Zm0 2.84L17 10.3V18h-2v-5H9v5H7v-7.7l5-4.46Z" />
  ),
  holidays: (
    <path d="M12 2a9 9 0 0 0-9 9h8v8a2 2 0 0 1-2 2h2a4 4 0 0 0 4-4v-6h6a9 9 0 0 0-9-9Z" />
  ),
  trains: (
    <path d="M12 2c-4 0-7 .5-7 4v9.5A3.5 3.5 0 0 0 8.5 19L7 20.5v.5h2l2-2h2l2 2h2v-.5L15.5 19a3.5 3.5 0 0 0 3.5-3.5V6c0-3.5-3-4-7-4ZM8.5 17a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm7 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM17 11H7V6h10v5Z" />
  ),
  buses: (
    <path d="M4 16c0 .88.39 1.67 1 2.22V20a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h8v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1.78c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4S4 2.5 4 6v10Zm3.5 1a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm9 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3ZM6 11V6h12v5H6Z" />
  ),
  cabs: (
    <path d="m18.92 6.01-.72-2.06A1.5 1.5 0 0 0 16.78 3H7.22a1.5 1.5 0 0 0-1.42.95L5.08 6.01 3 11v8a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-1h12v1a1 1 0 0 0 1 1h1a1 1 0 0 0 1-1v-8l-2.08-4.99ZM6.85 5h10.29l1.04 3H5.81l1.04-3ZM6.5 15a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Zm11 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z" />
  ),
  tours: (
    <path d="M12 2a6 6 0 0 0-6 6c0 4.5 6 11 6 11s6-6.5 6-11a6 6 0 0 0-6-6Zm0 8.5A2.5 2.5 0 1 1 12 5a2.5 2.5 0 0 1 0 5.5ZM4 20h16v2H4v-2Z" />
  ),
  visa: (
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm-2 15a3 3 0 1 1 0-6 3 3 0 0 1 0 6Zm1-9V3.5L17.5 8H13Z" />
  ),
  forex: (
    <path d="M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 14H4V9h16v9Zm-4-5h2v2h-2v-2Zm-4 0h2v2h-2v-2Z" />
  ),
  insurance: (
    <path d="M12 2 4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3Zm1 14h-2v-3H8v-2h3V8h2v3h3v2h-3v3Z" />
  )
};

export function CategoryIcon({ id, active }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`cat-svg ${active ? 'active' : ''}`}
      fill="currentColor"
      aria-hidden="true"
    >
      {ICONS[id] || ICONS.hotels}
    </svg>
  );
}
