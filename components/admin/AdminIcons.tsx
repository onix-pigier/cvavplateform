/** Pictogrammes du panel : mêmes règles que PortalIcons (trait de 2 px, bouts ronds). */
const paths = {
  home: "M4 11.5 12 5l8 6.5M6.5 10v9h11v-9M10 19v-5h4v5",
  inbox: "M4 13l2.5-7h11L20 13v5.5H4ZM4 13h4.5l1.5 2.5h4l1.5-2.5H20",
  mail: "M4 6.5h16v11.500H4ZM4.500 7.500 12 13l7.500-5.500",
  stamp: "M6 4h9l3 3v13H6ZM9.5 13.5l2 2 3.5-4",
  calendar: "M5 7h14v12H5ZM5 11h14M9 4.5V8M15 4.5V8",
  people: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM3.5 19c.4-3.3 2.4-5 5.5-5s5.100 1.700 5.500 5M15.500 5.300a3 3 0 0 1 0 5.400M17 14.300c2 .6 3.200 2.200 3.500 4.700",
  church: "M12 3v5M10 5h4M6 20V12.500L12 8l6 4.500V20ZM10.500 20v-4h3v4",
  key: "M14.500 9.500a4 4 0 1 0-3.700 4l1.700-1.700h2v-2ZM13 12l6.500 6.500V20H17l-1-1",
  lock: "M6.500 11h11v8.500h-11ZM9 11V8a3 3 0 0 1 6 0v3",
  chart: "M5 19h14M7.500 19v-6M12 19V6M16.500 19v-9",
  journal: "M6 4.500h12v15H6ZM9.500 9h5M9.500 12.500h5M9.500 16h3",
  globe: "M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM4.500 12h15M12 4c2.500 2.300 3.500 5 3.500 8s-1 5.700-3.500 8c-2.500-2.300-3.500-5-3.500-8s1-5.700 3.500-8",
  download: "M12 4v11M7.5 10.5 12 15l4.500-4.500M5 19.500h14",
  plus: "M12 5v14M5 12h14",
  chevron: "M7 10l5 5 5-5",
  back: "M19 12H5M11 6l-6 6 6 6",
  user: "M12 11.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM5 20c.5-3.800 3-5.700 7-5.700s6.500 1.900 7 5.700",
  alert: "M12 8v5M12 16.500v.01M12 3.500 21 19.500H3Z",
} as const;

export type AdminIconName = keyof typeof paths;

export function AdminIcon({ name, className = "h-5 w-5" }: { name: AdminIconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={paths[name]} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
