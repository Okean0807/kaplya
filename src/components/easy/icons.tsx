import type { ReactNode } from "react";

/**
 * Pictures of the «Чайник» mode. All of them are drawn here by hand as SVG: no icon font, no emoji, no files.
 * The grid is 32×32; a dark soft outline keeps them readable on bubbles of any colour.
 */
const LINE = { stroke: "#0b2a36", strokeWidth: 1.6, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const eye = (x: number, y: number, r = 2.1) => (
  <>
    <circle cx={x} cy={y} r={r} fill="#fff" stroke="none" />
    <circle cx={x + r * 0.25} cy={y + r * 0.15} r={r * 0.5} fill="#0b2a36" stroke="none" />
  </>
);
const face = (skin: string, eyes: ReactNode, mouth: string) => (
  <>
    <circle cx="16" cy="16" r="12" fill={skin} />
    <ellipse cx="12" cy="9" rx="4" ry="2" fill="#fff" opacity=".55" stroke="none" />
    {eyes}
    <path d={mouth} fill="none" />
  </>
);

const ART = {
  drop: (
    <>
      <path d="M16 3c5 7 9 11 9 16a9 9 0 0 1-18 0c0-5 4-9 9-16Z" fill="#6fd6f5" />
      <path d="M11 19c0-3 1.5-5 3-7" fill="none" stroke="#fff" strokeWidth="2.2" />
      {eye(13.5, 20)}
      {eye(19, 20)}
    </>
  ),
  blood: (
    <>
      <path d="M16 3c5 7 9 11 9 16a9 9 0 0 1-18 0c0-5 4-9 9-16Z" fill="#f0525f" />
      <path d="M11 19c0-3 1.5-5 3-7" fill="none" stroke="#ffd5d8" strokeWidth="2.2" />
      <ellipse cx="17" cy="21" rx="4.5" ry="3" fill="#c42f41" stroke="none" />
    </>
  ),
  play: <path d="M11 7.5v17l14-8.5Z" fill="#fff" />,
  pause: <path d="M9 7h5v18H9ZM18 7h5v18h-5Z" fill="#fff" />,
  gamepad: (
    <>
      <path d="M9 10h14c4 0 6 5 6 10 0 4-4 4-6 1l-1-1.5H10L9 21c-2 3-6 3-6-1 0-5 2-10 6-10Z" fill="#ffe27a" />
      <path d="M8 15h5M10.5 12.5v5" strokeWidth="2.2" />
      <circle cx="20" cy="16.5" r="1.6" fill="#f0525f" stroke="none" />
      <circle cx="23.5" cy="13.5" r="1.6" fill="#3ec8d8" stroke="none" />
    </>
  ),
  microscope: (
    <>
      <path d="m13 5 5 2-4 10-5-2Z" fill="#9fe7ff" />
      <path d="M18 11c6 1 7 9 1 13M8 26h16M10 20h8" fill="none" stroke="#dff7ff" strokeWidth="2.6" />
    </>
  ),
  worlds: (
    <>
      <circle cx="12" cy="13" r="8" fill="#6fd6f5" />
      <circle cx="21" cy="20" r="7" fill="#f0525f" />
      <ellipse cx="10" cy="9.5" rx="3" ry="1.6" fill="#fff" opacity=".7" stroke="none" />
      <ellipse cx="21" cy="20.5" rx="3.2" ry="2.2" fill="#c42f41" stroke="none" />
    </>
  ),
  soundOn: (
    <>
      <path d="M5 13h5l6-5v16l-6-5H5Z" fill="#fff" />
      <path d="M20 12c2 2 2 6 0 8M23.5 9c4 4 4 10 0 14" fill="none" stroke="#fff" strokeWidth="2.2" />
    </>
  ),
  soundOff: (
    <>
      <path d="M5 13h5l6-5v16l-6-5H5Z" fill="#fff" opacity=".75" />
      <path d="m20.5 13 6 6m0-6-6 6" fill="none" stroke="#fff" strokeWidth="2.2" />
    </>
  ),
  help: (
    <>
      <path d="M11.5 12c0-6 9.5-6 9.5 0 0 3.5-4.8 3.5-4.8 7" fill="none" stroke="#fff" strokeWidth="3" />
      <circle cx="16.2" cy="24" r="1.9" fill="#fff" stroke="none" />
    </>
  ),
  feedback: (
    <>
      <path d="M6 8.5a3 3 0 0 1 3-3h14a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-7l-5.5 5v-5H9a3 3 0 0 1-3-3Z" fill="#fff" stroke="none" />
      <path d="M10.5 11h11M10.5 15h7" fill="none" stroke="#24515f" strokeWidth="2.2" strokeLinecap="round" />
    </>
  ),
  close: <path d="m9.5 9.5 13 13m0-13-13 13" fill="none" stroke="#fff" strokeWidth="3" />,
  left: <path d="m19.5 7-9 9 9 9" fill="none" stroke="#fff" strokeWidth="3.2" />,
  right: <path d="m12.5 7 9 9-9 9" fill="none" stroke="#fff" strokeWidth="3.2" />,
  pin: (
    <>
      <path d="M16 20v8" fill="none" stroke="#fff" strokeWidth="2.6" />
      <path d="M11 4h10l-1.5 3v6l4.5 5v2H8v-2l4.5-5V7Z" fill="#ff7a6b" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
    </>
  ),
  whole: (
    <>
      <circle cx="16" cy="16" r="6.5" fill="#9fe7ff" />
      <path d="M5 11V5h6M21 5h6v6M27 21v6h-6M11 27H5v-6" fill="none" stroke="#fff" strokeWidth="2.4" />
    </>
  ),
  split: (
    <>
      <path d="M10.5 8.5c3.4 0 3.8 3 5.5 3s2.1-3 5.5-3a7.5 7.5 0 0 1 0 15c-3.4 0-3.8-3-5.5-3s-2.1 3-5.5 3a7.5 7.5 0 0 1 0-15Z" fill="#8fd8a0" />
      <circle cx="10.2" cy="16" r="2.6" fill="#2f7a34" stroke="none" />
      <circle cx="21.8" cy="16" r="2.6" fill="#2f7a34" stroke="none" />
    </>
  ),
  trash: (
    <>
      <path d="M8 11h16l-1.4 15.5H9.4Z" fill="#dfe9ee" />
      <path d="M6 10.5h20M13 10.5V7h6v3.5M13.5 15l.5 7M18.5 15l-.5 7" fill="none" />
    </>
  ),
  ruler: (
    <>
      <circle cx="9.5" cy="20.5" r="4.2" fill="#9fe7ff" />
      <circle cx="21" cy="13" r="8" fill="#5fc4e8" />
    </>
  ),
  dash: (
    <>
      <ellipse cx="20.5" cy="16" rx="8" ry="6" fill="#ffb95e" />
      <path d="M4 11h7M2.5 16h8M4 21h7" fill="none" stroke="#fff" strokeWidth="2.4" />
    </>
  ),
  heart: (
    <>
      <path d="M16 27C6 20 4 15 5.5 11 7.5 6 13.5 6.5 16 11c2.5-4.5 8.5-5 10.5 0C28 15 26 20 16 27Z" fill="#ff6b7d" />
      <path d="M9 13c0-2 1-3 2.5-3" fill="none" stroke="#fff" strokeWidth="2" />
    </>
  ),
  bolt: <path d="M18 3 7 18h7l-2 11 13-17h-8Z" fill="#ffd84a" />,
  happy: face("#ffe27a", <>{eye(12, 14)}{eye(20, 14)}</>, "M10.5 18.5c2 4.5 9 4.5 11 0"),
  calm: face("#a8ecc0", <>{eye(12, 14)}{eye(20, 14)}</>, "M11.5 20c2.5 1.8 6.5 1.8 9 0"),
  sad: face("#ffc27a", <>{eye(12, 14.5)}{eye(20, 14.5)}</>, "M11 21.5c2.5-3 7.5-3 10 0"),
  sick: face("#a9d96a", <path d="m10 12 3.5 3.5m0-3.5L10 15.5M18.5 12l3.5 3.5m0-3.5-3.5 3.5" fill="none" />, "M10.5 21c1.5-1.6 2.5 1 4 0s2.5 1 4 0 2 0 3 0"),
  sleepy: face("#b9c6ff", <path d="M9.5 14.5c1.2 1.5 3.3 1.5 4.5 0M18 14.5c1.2 1.5 3.3 1.5 4.5 0" fill="none" />, "M14 20.5h4"),
  feed: (
    <>
      <path d="M8 13h16l-1.5 13c-.2 1.5-12.8 1.5-13 0Z" fill="#ffc23d" />
      <path d="M7 9.5h18V13H7Z" fill="#ffe9ad" />
      <path d="M13 13v4c0 1.5 2 1.5 2 0v-1.5c0-1.5 2-1.5 2 0V19c0 1.7 2.2 1.7 2.2 0v-6" fill="#ffe27a" />
      <circle cx="12" cy="5.5" r="1.5" fill="#ffe27a" />
      <circle cx="19" cy="4.5" r="1.8" fill="#ffe27a" />
    </>
  ),
  weather: (
    <>
      <circle cx="21" cy="11" r="6" fill="#ffd84a" />
      <path d="M8 22c-5 0-5-7 0-7 1-6 10-6 11 0 6-1 6 7 1 7Z" fill="#eefaff" />
      <path d="m10 25-1 3m6-3-1 3m6-3-1 3" fill="none" stroke="#6fd6f5" strokeWidth="2" />
    </>
  ),
  mildsky: (
    <>
      <circle cx="17" cy="12" r="7" fill="#ffd84a" />
      <path d="M17 1.8v1.6M26.6 5.4l-1.2 1.1M28.4 13.5h-1.6M7.4 5.4l1.2 1.1" fill="none" stroke="#ffd84a" strokeWidth="2.2" />
      <path d="M8 27c-5 0-5-7 0-7 1-6 10-6 11 0 7-1 7 7 1 7Z" fill="#eefaff" />
      <path d="M11 22.6h.1M15.5 22.6h.1" stroke="#0b2a36" strokeWidth="1.9" />
      <path d="M12 24.4c.8.8 1.8.8 2.6 0" fill="none" stroke="#0b2a36" strokeWidth="1.3" />
    </>
  ),
  flasks: (
    <>
      <path d="M12.5 4h7M14 4v8L7 24c-1 2.5 0 4 2.5 4h13c2.5 0 3.5-1.5 2.5-4l-7-12V4" fill="#dff7ff" />
      <path d="M10.5 18h11l3 5.5c1 2.2 0 3.4-2 3.4h-13c-2 0-3-1.2-2-3.4Z" fill="#c07bff" stroke="none" />
      <circle cx="14" cy="22.5" r="1.5" fill="#fff" opacity=".8" stroke="none" />
      <circle cx="18.5" cy="20.5" r="1.1" fill="#fff" opacity=".8" stroke="none" />
    </>
  ),
  petri: (
    <>
      <ellipse cx="16" cy="19" rx="12.5" ry="8" fill="#dff7ff" />
      <ellipse cx="16" cy="16.5" rx="12.5" ry="8" fill="#a8ecc0" />
      <circle cx="11" cy="15" r="3" fill="#7ecb4f" />
      <circle cx="19.5" cy="18.5" r="2.4" fill="#ff8ec7" />
      <circle cx="20" cy="13" r="1.8" fill="#ffc23d" />
    </>
  ),
  peek: (
    <>
      <circle cx="14" cy="14" r="9" fill="#dff7ff" />
      <path d="m21 21 7 7" strokeWidth="4.2" />
      <circle cx="14" cy="14" r="5" fill="#7ecb4f" />
      <circle cx="15" cy="14.5" r="1.9" fill="#2f7a34" stroke="none" />
      <path d="M8.5 11c.8-1.8 2-2.7 3.5-3" fill="none" stroke="#fff" strokeWidth="2" />
    </>
  ),
  atlas: (
    <>
      <path d="M16 8c-3-2.5-7-3-11-2.5v18C9 23 13 23.5 16 26c3-2.5 7-3 11-2.5v-18C23 5 19 5.5 16 8Z" fill="#ffe9ad" />
      <path d="M16 8v18" />
      <circle cx="10.5" cy="14.5" r="2.8" fill="#7ecb4f" />
      <circle cx="21.5" cy="14.5" r="2.8" fill="#ff8ec7" />
    </>
  ),
  dice: (
    <>
      <rect x="6" y="6" width="20" height="20" rx="5" fill="#fff" />
      <circle cx="11.5" cy="11.5" r="2" fill="#f0525f" stroke="none" />
      <circle cx="16" cy="16" r="2" fill="#3ec8d8" stroke="none" />
      <circle cx="20.5" cy="20.5" r="2" fill="#7ecb4f" stroke="none" />
    </>
  ),
  sun: (
    <>
      <path d="M16 2v4M16 26v4M2 16h4M26 16h4M6 6l3 3M23 23l3 3M26 6l-3 3M9 23l-3 3" stroke="#ffe27a" strokeWidth="2.8" />
      <circle cx="16" cy="16" r="7.5" fill="#ffd84a" />
    </>
  ),
  moon: (
    <>
      <path d="M21 4a12 12 0 1 0 7 17A10.5 10.5 0 0 1 21 4Z" fill="#ffe9ad" />
      <path d="m24 7 .8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8Z" fill="#fff" stroke="none" />
    </>
  ),
  fire: (
    <>
      <path d="M17 2c1 6 9 9 9 17a10 10 0 0 1-20 0c0-4 2-6 4-8 0 3 1 4 2.5 4C13 10 13 6 17 2Z" fill="#ff8a3d" />
      <path d="M16.5 15c.5 3 4 4 4 8a4.5 4.5 0 0 1-9 0c0-3.5 4-4 5-8Z" fill="#ffe27a" stroke="none" />
    </>
  ),
  frost: (
    <path d="M16 3v26M4.7 9.5l22.6 13M27.3 9.5l-22.6 13M12.5 5l3.5 3 3.5-3M12.5 27l3.5-3 3.5 3M5 14l4-2-.5-4.5M27 14l-4-2 .5-4.5M5 18l4 2-.5 4.5M27 18l-4 2 .5 4.5" fill="none" stroke="#fff" strokeWidth="2.2" />
  ),
  rain: (
    <>
      <path d="M8 17c-5 0-5-7 0-7 1-7 12-7 13 0 7-1 7 7 1 7Z" fill="#eefaff" />
      <path d="M9.5 20.5c1.8 2.5 2.3 3.5 2.3 4.5a2.3 2.3 0 0 1-4.6 0c0-1 .5-2 2.3-4.5ZM20 20.5c1.8 2.5 2.3 3.5 2.3 4.5a2.3 2.3 0 0 1-4.6 0c0-1 .5-2 2.3-4.5Z" fill="#6fd6f5" />
    </>
  ),
  shake: (
    <>
      <g transform="rotate(14 16 17)">
        <path d="M16 5c3.6 5 6.5 8.2 6.5 12.4a6.5 6.5 0 0 1-13 0C9.5 13.2 12.4 10 16 5Z" fill="#6fd6f5" />
        <path d="M12.6 17.5c0-2 .9-3.6 2-5" fill="none" stroke="#fff" strokeWidth="2" />
      </g>
      <path d="M6.2 10.5l-2.2 3 2.6 3-2.6 3 2.2 3M25.8 10.5l2.2 3-2.6 3 2.6 3-2.2 3" fill="none" stroke="#fff" strokeWidth="2.4" />
    </>
  ),
  salt: (
    <>
      <path d="M11 9h10l2 17c0 2-14 2-14 0Z" fill="#fff" />
      <path d="M11 9c0-6 10-6 10 0Z" fill="#9fb6c2" />
      <path d="M14 6.5h.1M16 5.5h.1M18 6.5h.1" stroke="#0b2a36" strokeWidth="1.8" />
      <path d="M13.5 15.5h5v5h-5Z" fill="#9fe7ff" />
    </>
  ),
  lemon: (
    <>
      <path d="M4 17c0-6 5-10 12-10 4 0 6 1.5 8 3l4 .5-1 4c.5 7-5 11.5-11 11.5S4 23 4 17Z" fill="#ffd84a" />
      <path d="M9 15c1-3 4-4 6.5-4" fill="none" stroke="#fff" strokeWidth="2.2" />
      <path d="M18 6c1-3 4-4 7-3-1 3-4 4-7 3Z" fill="#7ecb4f" />
    </>
  ),
  soap: (
    <>
      <rect x="4" y="14" width="24" height="12" rx="6" fill="#c9a6ff" />
      <path d="M9 18.5h8" stroke="#fff" strokeWidth="2.4" />
      <circle cx="11" cy="8.5" r="3.5" fill="#eefaff" />
      <circle cx="19" cy="6.5" r="2.3" fill="#eefaff" />
      <circle cx="23" cy="10.5" r="1.6" fill="#eefaff" />
    </>
  ),
  uv: (
    <>
      <path d="M11 4h10v7H11Z" fill="#9fb6c2" />
      <path d="M11 11h10l3 4H8Z" fill="#7a5cff" />
      <path d="M11 18 8.5 27M16 18v10M21 18l2.5 9" fill="none" stroke="#d9b8ff" strokeWidth="2.8" />
    </>
  ),
  pill: (
    <g transform="rotate(-40 16 16)">
      <rect x="4" y="10.5" width="24" height="11" rx="5.5" fill="#fff" />
      <path d="M16 10.5h6.5a5.5 5.5 0 0 1 0 11H16Z" fill="#ff6b7d" />
      <path d="M8.5 13.5h5" stroke="#cfe9f2" strokeWidth="1.8" />
    </g>
  ),
  bubbles: (
    <>
      <circle cx="12" cy="19" r="7.5" fill="#dff7ff" />
      <circle cx="22" cy="11" r="5" fill="#dff7ff" />
      <circle cx="23" cy="23" r="3.2" fill="#dff7ff" />
      <circle cx="11" cy="7" r="2.4" fill="#dff7ff" />
      <path d="M7.5 18c.3-2 1.5-3.3 3.5-3.6M19.5 10.5c.2-1.2 1-1.9 2-2" fill="none" stroke="#fff" strokeWidth="2" />
    </>
  ),
  skull: (
    <>
      <path d="M16 4c-7 0-11 4.5-11 10 0 4 2 6 4.5 7v4.5c0 1.5 13 1.5 13 0V21c2.5-1 4.5-3 4.5-7 0-5.5-4-10-11-10Z" fill="#eafff9" />
      <ellipse cx="11.5" cy="14" rx="2.8" ry="3.2" fill="#0b6d6a" stroke="none" />
      <ellipse cx="20.5" cy="14" rx="2.8" ry="3.2" fill="#0b6d6a" stroke="none" />
      <path d="M16 17.5v2.5M13.5 23v3M18.5 23v3" />
    </>
  ),
  virus: (
    <>
      <path d="M16 3v5M16 24v5M3 16h5M24 16h5M7 7l3.5 3.5M21.5 21.5 25 25M25 7l-3.5 3.5M10.5 21.5 7 25" strokeWidth="2.4" />
      <circle cx="16" cy="16" r="8.5" fill="#ff7bb0" />
      {eye(13, 15)}
      {eye(19, 15)}
      <path d="M13 20c2-1.5 4-1.5 6 0" fill="none" />
    </>
  ),
  algae: (
    <>
      <path d="M16 3c7 4 7 22 0 26-7-4-7-22 0-26Z" fill="#8fd85a" />
      <path d="M16 6v20M12 11l4 2 4-2M11.5 17l4.5 2 4.5-2" fill="none" stroke="#3f8a2c" />
      {eye(13.6, 15, 1.7)}
      {eye(18.6, 15, 1.7)}
    </>
  ),
  hunter: (
    <>
      <path d="M8 6c4-3 6 2 9 1s8-3 9 2-3 5-2 9 1 8-4 8-5-3-9-1-8 0-7-5 3-4 2-7-2-5 2-7Z" fill="#ff7a6b" />
      {eye(13, 13, 2.4)}
      {eye(20, 12.5, 2.4)}
      <path d="M12 19c2.5 2.5 6 2.5 8.5 0l-1.5 2.5-1.5-1.3-1.5 1.5-1.5-1.5-1.3 1Z" fill="#fff" />
    </>
  ),
  grazer: (
    <>
      <path d="M22 17c4 1 5-4 8-2" fill="none" strokeWidth="2.4" />
      <ellipse cx="13" cy="16" rx="10" ry="8" fill="#ffb94d" />
      {eye(9.5, 14)}
      {eye(15, 14)}
      <path d="M9 19c2 1.8 4.5 1.8 6.5 0" fill="none" />
    </>
  ),
  yeast: (
    <>
      <circle cx="13" cy="19" r="9" fill="#ffe0a0" />
      <circle cx="22.5" cy="9.5" r="5.5" fill="#ffe0a0" />
      {eye(10.5, 18)}
      {eye(15.5, 18)}
      <path d="M11 22.5c1.5 1 3 1 4.5 0" fill="none" />
    </>
  ),
  toys: (
    <>
      <path d="M16 16 28 7M16 16 5 26" strokeWidth="2.4" />
      <path d="M16 4c5 1 7 6 3 9l-3 3-4-3c-4-3-1-8 4-9Z" fill="#ffd75e" />
      <path d="M28 17c-1 5-6 7-9 3l-3-4 3-4c3-3 8 0 9 5Z" fill="#7fe0ff" />
      <path d="M15 28c-5-1-7-6-3-9l4-3 3 4c3 3 1 8-4 8Z" fill="#a9ec6d" />
      <path d="M4 14c1-5 6-6 9-2l3 4-4 3c-4 3-9 0-8-5Z" fill="#ff9fcb" />
      <circle cx="16" cy="16" r="2.6" fill="#fff" />
    </>
  ),
  whirl: (
    <>
      <path d="M28 14c-1-7-9-10-16-8S2 17 7 22s14 4 16-2-3-10-8-9-6 6-3 8 6 1 6-2" fill="none" stroke="#0b2a36" strokeWidth="5" />
      <path d="M28 14c-1-7-9-10-16-8S2 17 7 22s14 4 16-2-3-10-8-9-6 6-3 8 6 1 6-2" fill="none" stroke="#c9f3ff" strokeWidth="2.6" />
      <circle cx="26" cy="24" r="2" fill="#fff" />
      <circle cx="5" cy="8" r="1.6" fill="#fff" />
    </>
  ),
  magnet: (
    <>
      <path d="M5 6h7v11a4 4 0 0 0 8 0V6h7v11a11 11 0 0 1-22 0Z" fill="#ff6b6b" />
      <path d="M5 6h7v5H5ZM20 6h7v5h-7Z" fill="#fff" />
    </>
  ),
  mutator: (
    <>
      <path d="M9 3c0 9 14 8 14 17 0 4-3 6-3 9M23 3c0 9-14 8-14 17 0 4 3 6 3 9" fill="none" stroke="#0b2a36" strokeWidth="4.6" />
      <path d="M11 7h10M12 11h8M11 20h10M12 24h8" stroke="#ffe27a" strokeWidth="2.2" />
      <path d="M9 3c0 9 14 8 14 17 0 4-3 6-3 9" fill="none" stroke="#7fe0ff" strokeWidth="2.4" />
      <path d="M23 3c0 9-14 8-14 17 0 4 3 6 3 9" fill="none" stroke="#ff9fcb" strokeWidth="2.4" />
    </>
  ),
  laser: (
    <>
      <path d="M4 28 18 14" stroke="#0b2a36" strokeWidth="6" />
      <path d="M4 28 18 14" stroke="#dfe9ee" strokeWidth="3.4" />
      <path d="m22 2 1.6 5.4L29 6l-3 4.6 4 3.8-5.6.2L23 20l-2.4-5-5.4 1.6 2.6-5L14 8l5.4-.6Z" fill="#ffe27a" />
      <circle cx="22" cy="11" r="2.2" fill="#ff5a4f" stroke="none" />
    </>
  ),
  bubble: (
    <>
      <circle cx="16" cy="16" r="12" fill="#bfefff" fillOpacity=".55" stroke="#fff" strokeWidth="2.4" />
      <path d="M8.5 14c.6-3.5 2.6-5.6 6-6.4" fill="none" stroke="#fff" strokeWidth="2.8" />
      <circle cx="21" cy="21" r="1.8" fill="#fff" stroke="none" />
    </>
  ),
  halo: (
    <>
      <rect x="5" y="5" width="22" height="22" rx="3" fill="#ff9dbb" />
      <path d="M9 9h5" fill="none" stroke="#fff" strokeWidth="2.4" />
      {eye(12.5, 17)}
      {eye(19.5, 17)}
      <path d="M13 22c2 1.5 4 1.5 6 0" fill="none" />
    </>
  ),
  crystal: (
    <>
      <path d="M16 3 27 11v12l-11 6-11-6V11Z" fill="#eaf8ff" />
      <path d="M5 11l11 6 11-6M16 17v12" fill="none" />
      <path d="M9 10.5 15 7" fill="none" stroke="#9fd6f2" strokeWidth="2.4" />
    </>
  ),
  oilfilm: (
    <>
      <ellipse cx="16" cy="19" rx="13" ry="8" fill="#e2b13c" />
      <ellipse cx="12" cy="17" rx="4" ry="2" fill="#fff3b0" stroke="none" />
      <path d="M19 22c3 0 5-1 6-3" fill="none" stroke="#b56ad0" strokeWidth="2.2" />
      <path d="M16 3c2 3 3.5 4.5 3.5 6.5a3.5 3.5 0 0 1-7 0C12.500 7.500 14 6 16 3Z" fill="#e2b13c" />
    </>
  ),
  mist: (
    <>
      <path d="M10 5h5v5h5v5h-5v5h-5v-5H5v-5h5Z" fill="#8ff0a4" />
      <path d="M23 16v13M17.4 19.2l11.2 6.6M28.6 19.2l-11.2 6.6" stroke="#0b2a36" strokeWidth="4.4" />
      <path d="M23 16v13M17.4 19.2l11.2 6.6M28.6 19.2l-11.2 6.6" stroke="#dff7ff" strokeWidth="2.2" />
    </>
  ),
  amoeba: (
    <>
      <path d="M15 8c1-5 6-6 7-2s-2 6 1 7 7-1 7 3-5 5-8 5 0 6-4 7-4-5-7-5-7 3-9 0 3-5 4-8-3-6 0-8 7 5 9 1Z" fill="#d3a2ff" />
      <circle cx="13" cy="20" r="2.4" fill="#7a3fb8" stroke="none" />
      {eye(14, 13, 2.3)}
      {eye(20, 13.5, 2.3)}
    </>
  ),
  spirillum: (
    <>
      <path d="M3 21c2-9 6-9 8-2s5 7 7 0 5-8 10-9" fill="none" stroke="#0b2a36" strokeWidth="7.4" />
      <path d="M3 21c2-9 6-9 8-2s5 7 7 0 5-8 10-9" fill="none" stroke="#ff9fd0" strokeWidth="4.6" />
      {eye(26, 9.5, 2.2)}
    </>
  ),
  diatom: (
    <>
      <path d="m16 2 9 7v14l-9 7-9-7V9Z" fill="#a6f5dc" />
      <path d="M16 4v24M9 12h14M9 20h14" stroke="#fff" strokeWidth="1.4" />
      {eye(12.6, 16, 2.1)}
      {eye(19.4, 16, 2.1)}
    </>
  ),
  chain: (
    <>
      <circle cx="6" cy="22" r="4.6" fill="#8fe07a" />
      <circle cx="13" cy="17" r="4.6" fill="#8fe07a" />
      <circle cx="19.5" cy="12.5" r="4.6" fill="#8fe07a" />
      <circle cx="26" cy="8" r="4.6" fill="#a9f08f" />
      {eye(25, 7, 1.5)}
      {eye(28, 7.6, 1.3)}
    </>
  ),
  whale: (
    <>
      <path d="M22 16c3 0 4-3 7-5-1 4-1 7 0 10-3-1-4-4-7-4Z" fill="#6fa4f0" />
      <path d="M3 13c2-6 9-8 14-6s8 7 7 11-6 8-12 7-9-5-9-8c3 1 6 0 8-1-3-1-6-1-8-3Z" fill="#8ab8ff" />
      {eye(12, 10.5, 2.1)}
      <path d="M12 22c2 .8 5 .6 7-1" fill="none" stroke="#fff" />
    </>
  ),
  harpoon: (
    <>
      <path d="m17 15 13-13-3 9-4-1-1-4 8-4" fill="#fff2d6" />
      <path d="M21 11c1 7-4 14-11 13l-6 5 1-7-3-5 7 0C8 13 14 9 21 11Z" fill="#ff7a6b" />
      {eye(15, 16, 2.4)}
    </>
  ),
  armadillo: (
    <>
      <path d="M3 21C3 12 9 6 17 6s12 6 12 15c0 4-26 4-26 0Z" fill="#d6924a" />
      <path d="M10 9c-2 5-2 10-1 14.5M16 6.5c-1 6-1 11 0 17M22 8c1 5 1 10 0 15.5" fill="none" stroke="#ffdf9e" strokeWidth="2" />
      {eye(25.5, 17, 1.8)}
    </>
  ),
  flows: (
    <>
      <circle cx="16" cy="16" r="6.5" fill="#7be08a" />
      <path d="M3 9c4-3 7-2 9 1M29 23c-4 3-7 2-9-1" fill="none" stroke="#fff" strokeWidth="2.4" />
      <path d="m9.5 11.5 3.4-.6-.6-3.4M22.5 20.5l-3.4.6.6 3.4" fill="none" stroke="#fff" strokeWidth="2.4" />
      <circle cx="25" cy="8" r="3" fill="#7fd6ff" />
      <circle cx="7" cy="24" r="3" fill="#ffc25a" />
    </>
  ),
  cleaner: (
    <>
      <path d="M5 9 2.5 6.5M11 6 10 2.5M18 6l1-3.5M25 8.5l3-2.5M5 23l-2.5 2.5M11 26l-1 3.5M18 26l1 3.5M25 23.5l3 2.5M3.5 16H1M31 16h-2.5" fill="none" stroke="#8af0dc" strokeWidth="2.4" />
      <rect x="4" y="7" width="24" height="18" rx="9" fill="#35cdb4" />
      <path d="m20.5 10.5 1.4 4.1 4.1 1.4-4.1 1.4-1.4 4.1-1.4-4.1-4.1-1.4 4.1-1.4Z" fill="#fff" stroke="none" />
      {eye(10.5, 15.5, 2.3)}
    </>
  ),
  leech: (
    <>
      <path d="M25 9A11 11 0 1 0 26 22" fill="none" stroke="#0b2a36" strokeWidth="8" />
      <path d="M25 9A11 11 0 1 0 26 22" fill="none" stroke="#ff8f7a" strokeWidth="5" />
      <path d="m23 4 5 5-6 2" fill="#fff" />
      {eye(9.5, 12, 2)}
    </>
  ),
  filter: (
    <>
      <path d="M8 8 4 6M6 13l-4-1M6 19l-4 1M8 24l-4 2M24 8l4-2M26 13l4-1M26 19l4 1M24 24l4 2" />
      <ellipse cx="16" cy="16" rx="10" ry="12" fill="#6fdbe6" />
      {eye(13, 12)}
      {eye(19, 12)}
      <ellipse cx="16" cy="20" rx="3.5" ry="3" fill="#1d6d7c" stroke="none" />
    </>
  ),
  jelly: (
    <>
      <path d="M8 17c-2 4 1 6-1 11M13 18c-1 4 1 6 0 10M19 18c1 4-1 6 0 10M24 17c2 4-1 6 1 11" fill="none" stroke="#6dffa8" strokeWidth="2.2" />
      <path d="M4 17C4 7 9 4 16 4s12 3 12 13c-4 3-20 3-24 0Z" fill="#8af0b8" />
      {eye(12.5, 12)}
      {eye(19.5, 12)}
    </>
  ),
  scavenger: (
    <>
      <rect x="3" y="10" width="26" height="12" rx="6" fill="#c3a2ff" />
      {eye(21, 15)}
      {eye(25.2, 15, 1.7)}
      <path d="M8 13v6M12.5 13v6" stroke="#7d5bc9" />
    </>
  ),
  school: (
    <>
      <ellipse cx="10" cy="10" rx="6" ry="4" fill="#ffd36b" />
      <ellipse cx="22" cy="15" rx="6" ry="4" fill="#ffd36b" />
      <ellipse cx="11" cy="22" rx="6" ry="4" fill="#ffd36b" />
      {eye(8, 9.5, 1.4)}
      {eye(20, 14.5, 1.4)}
      {eye(9, 21.5, 1.4)}
    </>
  ),
  redcell: (
    <>
      <ellipse cx="16" cy="16" rx="13" ry="10.5" fill="#f0525f" />
      <ellipse cx="16" cy="17" rx="6.5" ry="4.5" fill="#c42f41" stroke="none" />
      <path d="M7 12c2-3 5-4 8-4" fill="none" stroke="#ffd5d8" strokeWidth="2.2" />
    </>
  ),
  bacteria: (
    <>
      <rect x="4" y="5" width="17" height="9" rx="4.5" fill="#8fd85a" transform="rotate(14 12 9)" />
      <rect x="11" y="18" width="17" height="9" rx="4.5" fill="#8fd85a" transform="rotate(-12 20 22)" />
      {eye(10, 9, 1.6)}
      {eye(17, 23, 1.6)}
    </>
  ),
  parasite: (
    <>
      <ellipse cx="16" cy="16" rx="13" ry="10.5" fill="#f0525f" />
      <circle cx="17" cy="16" r="5.5" fill="#6b4ba8" />
      {eye(15.3, 15, 1.5)}
      {eye(19, 15, 1.5)}
      <path d="M15 18.5c1.5-1 3-1 4 0" fill="none" stroke="#fff" />
    </>
  ),
  helperVirus: (
    <>
      <circle cx="13.5" cy="17.5" r="10" fill="#a9c8ff" />
      <circle cx="13" cy="18.5" r="6" fill="#5b7fd6" stroke="none" />
      <path d="M24 3v3M24 14v3M17.5 10h3M27.5 10h3" strokeWidth="2" />
      <circle cx="24" cy="10" r="4.5" fill="#ff7bb0" />
    </>
  ),
  macrophageVirus: (
    <>
      <path d="M6 12c-4-4 1-7 4-4 2-5 8-4 8 1 5-2 8 3 5 6 4 3 2 8-3 7-1 5-8 6-9 1-5 2-8-3-5-6-3-1-2-4 0-5Z" fill="#ffc48a" />
      <circle cx="13.5" cy="16" r="4" fill="#c47a3c" stroke="none" />
      <path d="M25 18v2.5M25 28v2M19.5 24.5H22M28 24.5h2" strokeWidth="2" />
      <circle cx="25" cy="24.5" r="4" fill="#ff7bb0" />
    </>
  ),
  blast: (
    <>
      <circle cx="16" cy="16" r="12.5" fill="#d9a6ff" />
      <circle cx="16.5" cy="17" r="9" fill="#8a4fc7" stroke="none" />
      {eye(13, 15.5)}
      {eye(20, 15.5)}
      <path d="M12.5 21.5c2.5-2 5.5-2 8 0" fill="none" stroke="#fff" />
    </>
  ),
  antiparasite: (
    <>
      <path d="M12.5 4h7M14 4v7a9 9 0 1 0 4 0V4" fill="#dff7ff" />
      <path d="M8 18a8.3 8.3 0 0 0 16 0Z" fill="#ffb03d" stroke="none" />
      <path d="m13 19 6 5m0-5-6 5" stroke="#fff" strokeWidth="2" />
    </>
  ),
  chemo: (
    <>
      <path d="M10 5h12v5l-2 2v13c0 3-8 3-8 0V12l-2-2Z" fill="#dff7ff" />
      <path d="M12 16h8v9c0 3-8 3-8 0Z" fill="#c07bff" stroke="none" />
      <path d="M12 20h3M12 16h4" stroke="#fff" />
    </>
  ),
  shield: (
    <>
      <path d="M16 3 5 7c0 11 3 18 11 22 8-4 11-11 11-22Z" fill="#6fd6f5" />
      <path d="m16 9 2 4.3 4.7.5-3.5 3.2 1 4.7-4.2-2.4-4.2 2.4 1-4.7-3.5-3.2 4.7-.5Z" fill="#ffe27a" />
    </>
  ),
  macrophage: (
    <>
      <path d="M8 9c-4-4 2-8 5-4 3-4 9-2 8 2 5-1 8 4 5 7 4 4 1 9-4 8-1 5-9 6-10 1-5 2-9-3-6-7-3-2-2-6 2-7Z" fill="#ffc48a" />
      <path d="M12 12c4-3 9 0 8 4s-7 5-9 1c0-2-.5-4 1-5Z" fill="#c47a3c" stroke="none" />
    </>
  ),
  neutrophil: (
    <>
      <path d="M16 4c5-1 6 3 8 5s5 4 3 8-3 5-5 7-6 4-9 2-6-1-8-4 0-5-1-8 1-6 4-7 4-2 8-3Z" fill="#d6e6ff" />
      <path d="M12 12c2-2 4 0 3 2s2 2 4 1 4 2 2 4-3 1-4 3-4 1-4-1 0-3-2-4-1-3 1-5Z" fill="#6b5bd0" stroke="none" />
    </>
  ),
  lymph: (
    <>
      <circle cx="16" cy="16" r="12.5" fill="#cfe6ff" />
      <circle cx="16" cy="17" r="9" fill="#5b6fd6" stroke="none" />
      {eye(13, 15.5)}
      {eye(19, 15.5)}
      <path d="M13 21c2 1.5 4 1.5 6 0" fill="none" stroke="#fff" />
    </>
  ),
  fungus: (
    <>
      <path d="M9 21 4 28M20 24l3 5M24 14l5-4M12 8 9 3" fill="none" stroke="#f3dc96" strokeWidth="3.4" />
      <circle cx="14" cy="17" r="9" fill="#f3dc96" />
      <circle cx="24" cy="12" r="4.6" fill="#f3dc96" />
      {eye(11.5, 15.5)}
      {eye(17, 15.5)}
      <path d="M11.5 21c2-1.5 4-1.5 5.5 0" fill="none" />
    </>
  ),
  clot: (
    <>
      <path d="M3 8c9 5 17 12 26 15M4 25C12 18 20 11 28 6M15 3c1 9 1 18 3 26M3 16c9-2 17 0 26-1" fill="none" stroke="#ffe9c2" strokeWidth="2" />
      <ellipse cx="11" cy="13" rx="6" ry="4.5" fill="#f0525f" />
      <ellipse cx="21" cy="19" rx="6" ry="4.5" fill="#f0525f" />
      <path d="M8.5 13.5h5M18.5 19.5h5" stroke="#c42f41" strokeWidth="2.4" />
    </>
  ),
  angry: face(
    "#ff9a6b",
    <>
      {eye(12, 16)}
      {eye(20, 16)}
      <path d="m8 11 6 3M24 11l-6 3" strokeWidth="2.4" />
    </>,
    "M11.5 23c3-3 6-3 9 0",
  ),
  soothed: face("#a9bdff", <path d="M9 15c1.5 1.8 4 1.8 5.5 0M17.5 15c1.5 1.8 4 1.8 5.5 0" fill="none" />, "M12 21c2.5 2 5.5 2 8 0"),
  antiviral: (
    <>
      <path d="M16 6v3M16 23v3M6 16h3M23 16h3M9 9l2 2M21 21l2 2M23 9l-2 2M9 23l2-2" stroke="#8fc8ff" strokeWidth="2.6" />
      <circle cx="16" cy="16" r="7" fill="#8fc8ff" />
      <circle cx="16" cy="16" r="13" fill="none" stroke="#fff" strokeWidth="2.6" />
      <path d="m7 7 18 18" stroke="#fff" strokeWidth="2.6" />
    </>
  ),
  antifungal: (
    <>
      <path d="M10 4h8v4h-8Z" fill="#9ff0b4" />
      <path d="M8 8h12l1 4v14c0 3-14 3-14 0V12Z" fill="#dff7ff" />
      <path d="M7.5 16h13v9c0 2.5-13 2.5-13 0Z" fill="#5fcf7c" stroke="none" />
      <path d="M24 6h3M24.5 10l3 1.5M24.5 2.5l3-1" stroke="#dff7ff" strokeWidth="2" />
      <circle cx="14" cy="20.5" r="2.8" fill="#f3dc96" />
    </>
  ),
  unclot: (
    <>
      <path d="M4 7c4 1 6 3 8 6M28 7c-4 1-6 3-8 6M4 26c4-1 6-3 8-6M28 26c-4-1-6-3-8-6" fill="none" stroke="#ffe9c2" strokeWidth="2.6" strokeDasharray="4 3" />
      <path d="M16 6c4 5 6 8 6 12a6 6 0 0 1-12 0c0-4 2-7 6-12Z" fill="#7df0e0" />
      <path d="M13 18c0-2 1-3 2-4.5" fill="none" stroke="#fff" strokeWidth="2" />
    </>
  ),
  cooler: (
    <>
      <path d="M10 5a4 4 0 0 1 8 0v13a7 7 0 1 1-8 0Z" fill="#dff7ff" />
      <circle cx="14" cy="23.5" r="4" fill="#5fb4ff" stroke="none" />
      <path d="M14 22V14" stroke="#5fb4ff" strokeWidth="3" />
      <path d="M25 6v11m-3.5-3.5L25 17l3.5-3.5" fill="none" stroke="#bfe6ff" strokeWidth="2.4" />
    </>
  ),
  wound: (
    <>
      <path d="M5 24C3 12 10 4 19 4c4 0 7 1.5 9 4l-5 3 4 3-5 2 4 4c-2 6-6 9-11 9-5 0-9-2-10-5Z" fill="#f0525f" />
      <path d="M21 13c3 1 5 2 8 4M20 18c3 0 6 1 9 3" fill="none" stroke="#ffe9c2" strokeWidth="2.2" />
      <circle cx="26" cy="24" r="2.6" fill="#ffb7d5" />
    </>
  ),
  pollen: (
    <>
      <circle cx="16" cy="16" r="7.5" fill="#f2c443" />
      <path d="M16 3v5M16 24v5M3 16h5M24 16h5M6.8 6.8l3.5 3.5M21.7 21.7l3.5 3.5M25.2 6.8l-3.5 3.5M10.3 21.7l-3.5 3.5" fill="none" stroke="#e08f2a" strokeWidth="2.4" />
      <circle cx="14" cy="14" r="1.5" fill="#fff4b8" stroke="none" />
    </>
  ),
  antihistamine: (
    <>
      <path d="M16 3c5 6 9 10.5 9 15a9 9 0 0 1-18 0c0-4.5 4-9 9-15Z" fill="#9fe3d6" />
      <path d="M11.5 18.5l3.2 3.2 6-6.5" fill="none" stroke="#12665a" strokeWidth="2.8" />
    </>
  ),
  mast: (
    <>
      <circle cx="16" cy="16" r="12.5" fill="#f2a56b" />
      {[[10, 11], [20, 10], [23, 17], [18, 23], [9, 20], [14, 16]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.2" fill="#b0452a" stroke="none" />)}
      {eye(13.3, 14.5)}
      {eye(18.7, 14.5)}
    </>
  ),
  plasmocyte: (
    <>
      <ellipse cx="16" cy="16" rx="13" ry="11" fill="#9db8ee" />
      <circle cx="10" cy="17" r="5.6" fill="#5a3f9a" stroke="none" />
      {[[8, 15], [12, 15], [8, 19], [12, 19]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.3" fill="#2f1f5c" stroke="none" />)}
      {eye(18.6, 13.5)}
      {eye(23.4, 13.5)}
    </>
  ),
  sickle: (
    <>
      <path d="M3 22C7 7 25 7 29 22C22 16 10 16 3 22Z" fill="#e0525a" />
      {eye(13, 14)}
      {eye(19, 14)}
    </>
  ),
  antibody: (
    <>
      <path d="M16 28V17L7 7M16 17l9-10" fill="none" stroke="#0b2a36" strokeWidth="7" />
      <path d="M16 28V17L7 7M16 17l9-10" fill="none" stroke="#ffe27a" strokeWidth="4" />
      <path d="M3.5 11 9 5.5M28.5 11 23 5.5" fill="none" stroke="#ffb03d" strokeWidth="2.6" />
    </>
  ),
  phage: (
    <>
      <path d="M16 15v8M16 23l-6-3-4 8M16 23l6-3 4 8M16 23l-3 5M16 23l3 5" fill="none" stroke="#7df0e0" strokeWidth="2.2" />
      <path d="m16 2 7 4v7l-7 4-7-4V6Z" fill="#7df0e0" />
      {eye(13.3, 9.5, 1.7)}
      {eye(18.7, 9.5, 1.7)}
    </>
  ),
  vaccine: (
    <g transform="rotate(45 16 16)">
      <path d="M12 7h8v14h-8Z" fill="#dff7ff" />
      <path d="M12 13h8v8h-8Z" fill="#a8e86a" stroke="none" />
      <path d="M16 21v8M16 7V2M12 2h8M10 7h12" fill="none" stroke="#dff7ff" strokeWidth="2.2" />
    </g>
  ),
  platelet: (
    <>
      <path d="m16 2 2.5 7L25 5l-2 7 7 3-7 3 3 7-7-2-3 7-3-7-7 2 3-7-7-3 7-3-2-7 6.5 4Z" fill="#ffb3dc" />
      {eye(13.3, 14.5)}
      {eye(18.7, 14.5)}
      <path d="M13.5 19c1.5 1.3 3.5 1.3 5 0" fill="none" />
    </>
  ),
  filterWash: (
    <>
      <path d="M4 5h24l-9 11v9l-6 3V16Z" fill="#bfeaff" />
      <path d="M8 8h16" stroke="#a6d63c" strokeWidth="3" />
      <path d="M24 21c2 3 3 4 3 5.5a3 3 0 0 1-6 0c0-1.5 1-2.5 3-5.5Z" fill="#6fd6f5" />
    </>
  ),
  sonic: (
    <>
      <path d="M5 12h6v8H5Z" fill="#dcd0ff" />
      <path d="M14 11c2.5 3 2.5 7 0 10M18.5 8c4 5 4 11 0 16M23 5c5.5 7 5.5 15 0 22" fill="none" stroke="#dcd0ff" strokeWidth="2.6" />
    </>
  ),
  dripBag: (
    <>
      <path d="M9 3h14v12c0 4-14 4-14 0Z" fill="#dff7ff" />
      <path d="M9 9h14v6c0 4-14 4-14 0Z" fill="#6fd6f5" stroke="none" />
      <path d="M16 18v4" stroke="#dff7ff" strokeWidth="2.4" />
      <path d="M16 22c2 2.5 3 3.7 3 5a3 3 0 0 1-6 0c0-1.3 1-2.5 3-5Z" fill="#6fd6f5" />
    </>
  ),
  firstAid: (
    <>
      <path d="M12 8V5h8v3" fill="none" stroke="#fff" strokeWidth="2.4" />
      <rect x="3" y="8" width="26" height="19" rx="4" fill="#fff" />
      <path d="M16 12v11M10.5 17.5h11" stroke="#e0394a" strokeWidth="4.2" />
    </>
  ),
  doctor: (
    <>
      <path d="M5 29c0-6 5-8 11-8s11 2 11 8Z" fill="#fff" />
      <path d="m12.5 21.5 3.5 4 3.5-4" fill="#9fe7ff" />
      <circle cx="16" cy="14.5" r="7.5" fill="#ffd9b0" />
      <path d="M8 11.5C8 5 11 3 16 3s8 2 8 8.5c-4-1.8-12-1.8-16 0Z" fill="#fff" />
      <path d="M16 4.8v4.4M13.8 7h4.4" stroke="#e0394a" strokeWidth="2.2" />
      {eye(13, 15)}
      {eye(19, 15)}
    </>
  ),
  stethoscope: (
    <>
      <path d="M8 4c-3 8 1 13 5 13s8-5 5-13M13 17v4c0 8 11 8 11 0v-3" fill="none" stroke="#dff7ff" strokeWidth="2.8" />
      <circle cx="24" cy="15" r="3.6" fill="#6fd6f5" />
    </>
  ),
  spore: (
    <>
      <ellipse cx="16" cy="16" rx="11" ry="12.5" fill="#e3b56b" />
      <ellipse cx="16" cy="16" rx="7" ry="8.5" fill="#fff0c4" />
      <path d="M11.5 16c1 1.300 2.800 1.300 3.800 0M17 16c1 1.300 2.800 1.300 3.800 0" fill="none" />
    </>
  ),
  dna: (
    <>
      <path d="M10 3c0 9 12 8 12 13s-12 4-12 13" fill="none" stroke="#6fd6f5" strokeWidth="3" />
      <path d="M22 3c0 9-12 8-12 13s12 4 12 13" fill="none" stroke="#ff8ec7" strokeWidth="3" />
      <path d="M12 7h8M12 25h8M13 16h6" stroke="#fff" />
    </>
  ),
  vesicle: (
    <>
      <circle cx="16" cy="16" r="12" fill="#bfefff" />
      <circle cx="16" cy="16" r="8.5" fill="#6fc7e8" stroke="none" />
      <circle cx="16.5" cy="17" r="4.6" fill="none" stroke="#0b2a36" strokeWidth="4" />
      <circle cx="16.5" cy="17" r="4.6" fill="none" stroke="#ff9fcb" strokeWidth="2.2" strokeDasharray="5 1.8" />
      <ellipse cx="11.5" cy="9.5" rx="2.8" ry="1.5" fill="#fff" stroke="none" />
    </>
  ),
  grain: (
    <>
      <path d="m9 13 7-9 6 7-3 9-8 1Z" fill="#dff7ff" />
      <path d="m18 19 6-4 5 7-5 6-6-2Z" fill="#9fd8ef" />
      <path d="m5 22 5-3 4 5-4 5-5-2Z" fill="#c3ecfa" />
    </>
  ),
  star: <path d="m16 3.5 3.9 8 8.8 1.2-6.4 6.1 1.6 8.7-7.9-4.2-7.9 4.2 1.6-8.7-6.4-6.1 8.8-1.2Z" fill="#ffe27a" />,
  starOff: <path d="m16 3.5 3.9 8 8.8 1.2-6.4 6.1 1.6 8.7-7.9-4.2-7.9 4.2 1.6-8.7-6.4-6.1 8.8-1.2Z" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinejoin="round" />,
  crumb: (
    <>
      <path d="M7 14c-1-5 5-7 8-5s6-2 9 2-1 6 1 9-2 7-7 6-6 2-9-1-1-6-2-11Z" fill="#b99a6b" />
      <circle cx="13" cy="15" r="2" fill="#7c6242" stroke="none" />
      <circle cx="19.5" cy="20" r="2.6" fill="#8d714c" stroke="none" />
      <circle cx="5" cy="27" r="2" fill="#b99a6b" />
      <circle cx="27" cy="7" r="1.8" fill="#b99a6b" />
    </>
  ),
  nectar: (
    <>
      <path d="M16 4c5 7 9 11 9 15.5a9 9 0 0 1-18 0C7 15 11 11 16 4Z" fill="#ffd36b" />
      <path d="M11.5 20c0-3 1.5-5 3-7" fill="none" stroke="#fff6d5" strokeWidth="2.4" />
      <circle cx="19" cy="22" r="2" fill="#e59a1f" stroke="none" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconId = keyof typeof ART;
export const ICONS = ART as Record<IconId, ReactNode>;

export function Icon({ id, className = "size-7" }: { id: IconId; className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden="true" {...LINE} fill="none">
      {ART[id]}
    </svg>
  );
}
