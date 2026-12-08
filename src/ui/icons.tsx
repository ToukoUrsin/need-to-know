// One stroke family, 1.6px on a 24 grid.
const P = { fill: 'none', stroke: 'currentColor', 'stroke-width': 1.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' } as const
export const Mark = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true">
    <path d="M6 9.5c0-1.4 1.1-2.5 2.5-2.5h13.3l5.2 5.2v11.3c0 1.4-1.1 2.5-2.5 2.5H8.5C7.1 26 6 24.9 6 23.5z" fill="oklch(0.87 0.006 230)" stroke="currentColor" stroke-width="1.6" />
    <circle cx="11" cy="12" r="1.7" fill="oklch(0.925 0.009 155)" stroke="currentColor" stroke-width="1.4" />
    <path d="M3 5.5 13.5 16 3 26.5" fill="none" stroke="oklch(0.70 0.24 358)" stroke-width="3.2" stroke-linecap="round" />
  </svg>
)
export const Photo = () => <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><rect x="3" y="5" width="18" height="14" rx="2.5" /><circle cx="9" cy="10.5" r="1.8" /><path d="m21 15.5-4.6-4.6a1.6 1.6 0 0 0-2.3 0L6 19" /></svg>
export const Check = () => <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="m5 12.5 4.2 4.2L19 7" /></svg>
export const Cross = () => <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" /></svg>
export const Down = () => <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M12 4v11m0 0 4.5-4.5M12 15l-4.5-4.5M5 19.5h14" /></svg>
export const Lock = () => <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><rect x="5" y="10.5" width="14" height="9.5" rx="2" /><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" /></svg>
export const Link = () => <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
export const Scan = () => <svg viewBox="0 0 24 24" aria-hidden="true" {...P}><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M7 12h10" /></svg>
