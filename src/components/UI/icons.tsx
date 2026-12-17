const paths = {
  bracket: 'M3 3h5v7H3m0 4h5v7H3M8 6.5h6v11H8m6-5.5h7',
  play: 'M6 3l14 9-14 9z',
  list: 'M3 5h3M10 5h11M3 12h3M10 12h11M3 19h3M10 19h11',
  trophy: 'M8 4h8v5q0 6-4 6T8 9V4M8 6H4q0 6 5 6m7-6h4q0 6-5 6m-3 3v5m-4 0h8',
  pad: 'M6 6h12c2 0 3 2 4 11 0 4-3 3-6-1H8c-3 4-6 5-6 1C3 8 4 6 6 6ZM6 11h4m-2-2v4m8-1h.1m2-2h.1',
  settings: 'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11M9 4v4h4V4zM14 10v4h4v-4zM6 16v4h4v-4z',
  audio: 'M3 9h4l5-5v16l-5-5H3zM16 8q4 4 0 8m3-11q6 7 0 14',
  muted: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m0-6-6 6',
  arrow: 'M3 12h17m-7-7 7 7-7 7',
  prev: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  mix: 'M3 6h3c5 0 7 12 12 12h3m-4-4 4 4-4 4M3 18h3q2 0 4-3m4-6q2-3 4-3h3m-4-4 4 4-4 4',
  close: 'M6 6l12 12M18 6 6 18',
  pause: 'M8 5v14m8-14v14',
  check: 'M4 12l5 5L20 6',
  camera: 'M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  players: 'M12 8a4 4 0 1 0-8 0 4 4 0 1 0 8 0M1 20a7 6 0 0 1 14 0m0-16c6 0 6 8 0 8m3 2q4 1 4 6',
  edit: 'M4 16 17 3l4 4-13 13-5 1zM14 6l4 4',
  rotate: 'M7 16c-6-1-7-7 5-7s12 6 4 7M7 13l3 4-4 2M12 3v3',
  online: 'M2 9q10-9 20 0M5 12.5q7-6 14 0M8.5 16q3.5-3 7 0M12 19.5v.1',
  star: 'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.2 6L12 16.7 6.5 19.6l1.2-6L3.2 9.4l6.1-.8z',
};
export type IconId = keyof typeof paths;
export function Icon({ name }: { name: IconId }) {
  return (
    <svg
      className="ic"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <svg viewBox="0 0 60 38" aria-hidden="true">
        <path d="M10 8h16l-5 5H7zM3 17h16l-2 5H0zM6 26h13l2 5H3z" />
        <circle cx="39" cy="19" r="18" />
        <path d="M22 15q12 6 14-13M56 23q-13-5-14 13" stroke="#0a101c" strokeWidth="2.7" fill="none" />
      </svg>
      PÁDEL<span>PRO</span>
    </div>
  );
}
