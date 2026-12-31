import type { ReactNode } from "react";

// The signs of the interface, drawn as if cut in wood: a filled shape in the color of the text with
// its lines in the color of the ground. They only repeat what a word beside them says.

const LINE = "var(--icon-line, #1b1712)";
const cut = { fill: "none", stroke: LINE, strokeWidth: 1.4, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const ICONS = {
  wood: (
    <>
      <path d="M8.2 6.5h9.3a4 4.9 0 0 1 0 9.8H8.2z" transform="rotate(-14 12 12)" />
      <ellipse cx="8" cy="13" rx="3.6" ry="4.9" transform="rotate(-14 8 13)" fill="var(--icon-light, #f0cf96)" />
      <ellipse cx="8" cy="13" rx="1.7" ry="2.4" transform="rotate(-14 8 13)" {...cut} />
      <path d="M13.5 8.8l5-1.2M14.6 13.6l5-1.3" {...cut} />
    </>
  ),
  people: (
    <>
      <circle cx="8.6" cy="7.6" r="3.4" />
      <path d="M2.6 20c0-5 2.3-7.6 6-7.6s6 2.6 6 7.6z" />
      <circle cx="16.4" cy="8.6" r="2.8" opacity=".75" />
      <path d="M15.6 20h5.8c0-4.6-1.9-6.9-5-6.9-.9 0-1.6.2-2.3.5 1 1.6 1.5 3.7 1.5 6.4z" opacity=".75" />
    </>
  ),
  cycle: (
    <>
      <circle cx="12" cy="12" r="4.7" />
      <path
        d="M12 2.4v2.8M12 18.8v2.8M2.4 12h2.8M18.8 12h2.8M5.2 5.2l2 2M16.8 16.8l2 2M5.2 18.8l2-2M16.8 7.2l2-2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </>
  ),
  wave: (
    <>
      <path d="M5 2.6h1.9v18.8H5z" />
      <path d="M7.4 4c4-1.9 7.2 1.5 12.3-.3-1.3 2.5-1.3 4.7.3 7.3-5.1 1.7-8.6-1.5-12.6.3z" />
    </>
  ),
  raiders: (
    <>
      <path d="M12 3c-4.9 0-8 3.2-8 7.6 0 2.6 1.1 4.4 2.9 5.6l.4 3.7h9.4l.4-3.7c1.8-1.2 2.9-3 2.9-5.6C20 6.2 16.9 3 12 3z" />
      <circle cx="8.7" cy="11" r="2" fill={LINE} />
      <circle cx="15.3" cy="11" r="2" fill={LINE} />
      <path d="M12 13.3l-1 2h2zM10 17.3v2.4M14 17.3v2.4M12 17.3v2.4" {...cut} />
    </>
  ),
  cleared: (
    <>
      <path d="M12 2.5l8 2.7c.3 7.1-2 12.9-8 16.3-6-3.4-8.3-9.2-8-16.3z" />
      <path d="M8.2 11.8l2.8 2.9 5-5.6" {...cut} strokeWidth={2.2} />
    </>
  ),
  hauling: (
    <>
      <path d="M3.4 10h17.2l-2 10.2H5.4z" />
      <path d="M6.5 10c.4-4.2 2.4-6.3 5.5-6.3s5.1 2.1 5.5 6.3" fill="none" stroke="currentColor" strokeWidth="1.9" />
      <path d="M4.6 13.6h14.8M5 17h14M9.3 10.5l.8 9.3M14.7 10.5l-.8 9.3" {...cut} strokeWidth={1.1} />
    </>
  ),
  duty: (
    <>
      <path d="M4 13.5C4 7.9 7.2 4.3 12 4.3s8 3.6 8 9.2v2.2H4z" />
      <path d="M2.6 15.7h18.8v2.7H2.6zM11 2.2h2v14h-2z" />
      <path d="M4.5 15.7h15" {...cut} />
    </>
  ),
  towers: (
    <>
      <path d="M5.5 3h3v2.2h2V3h3v2.2h2V3h3v6.2l-1.8 1.6V21H7.3V10.8L5.5 9.2z" />
      <path d="M10.2 21v-4.2c0-1.2.8-1.9 1.8-1.9s1.8.7 1.8 1.9V21zM8 10.7h8" {...cut} />
    </>
  ),
  building: (
    <>
      <path d="M4.2 18.7L13 9.9l2.2 2.2-8.8 8.8c-1.7 1.5-3.8-.6-2.2-2.2z" />
      <path d="M10.3 6.2c2.6-2.7 5.7-3.5 9.3-2l-2.4 2.3 3.7 3.7-2.7 2.7-7.9-6.7z" />
    </>
  ),
  sawmills: (
    <>
      <path d="M12 3l1.5 2.3 2.6-1 .3 2.8 2.8.3-1 2.6L20.5 12l-2.3 1.5 1 2.6-2.8.3-.3 2.8-2.6-1L12 20.5l-1.5-2.3-2.6 1-.3-2.8-2.8-.3 1-2.6L3.5 12l2.3-1.5-1-2.6 2.8-.3.3-2.8 2.6 1z" />
      <circle cx="12" cy="12" r="2.7" fill={LINE} />
    </>
  ),
  stores: (
    <>
      <path d="M3.2 5h17.6v14.8H3.2z" />
      <path d="M3.6 8.6h16.8M3.6 16.2h16.8M7 5.3v14.2M17 5.3v14.2M7.3 16l9.4-7.2" {...cut} />
    </>
  ),
  forests: (
    <>
      <path d="M12 2.2l4.7 6.3h-2.3l4 5.2h-2.6l3.8 5H4.4l3.8-5H5.6l4-5.2H7.3z" />
      <path d="M10.8 18.7h2.4V22h-2.4z" />
    </>
  ),
  menu: <path d="M3.5 5.5h17v2.8h-17zM3.5 10.6h17v2.8h-17zM3.5 15.7h17v2.8h-17z" />,
  guide: (
    <>
      <path d="M2.8 4.8c3.7-.9 6.7-.4 9.2 1.5 2.5-1.9 5.5-2.4 9.2-1.5v13.7c-3.7-.8-6.7-.3-9.2 1.6-2.5-1.9-5.5-2.4-9.2-1.6z" />
      <path d="M12 6.5v13.2M5.4 8.5c1.5-.2 2.9 0 4.2.6M5.4 12c1.5-.2 2.9 0 4.2.6M18.6 8.5c-1.5-.2-2.9 0-4.2.6M18.6 12c-1.5-.2-2.9 0-4.2.6" {...cut} />
    </>
  ),
  pause: <path d="M6 4.5h4.2v15H6zM13.8 4.5H18v15h-4.2z" />,
  play: <path d="M6.5 4l13 8-13 8z" />,
  horn: (
    <>
      <path d="M3 9.5c5.5.8 9.9-1 13.8-5.7l3.8 9c-5.8 0-9.9 2.2-12.7 6.6C5.6 17.8 3.9 14 3 9.5z" />
      <path d="M6.9 9.9c.6 2.6 1.6 5 3.1 7M12.9 7.6c.8 2.4 1.8 4.4 3.1 6" {...cut} />
    </>
  ),
  upgrade: <path d="M12 3l8.5 8.6h-4.6V21H8.1v-9.4H3.5z" />,
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof ICONS;

export const isIcon = (name: string): name is IconName => name in ICONS;

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" data-icon={name}>
      {ICONS[name]}
    </svg>
  );
}
