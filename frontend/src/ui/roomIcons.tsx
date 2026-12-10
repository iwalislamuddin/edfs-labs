// Ikon garis 24×24 untuk tiap Room (stroke = currentColor, warna Zone dari CSS).
import type { ReactNode } from 'react'

const P: Record<string, ReactNode> = {
  spring: <path d="M12 2v3m0 0l-4 1.5 8 3-8 3 8 3-8 3 4 1.5m0 0v2.5M7 22h10" />,
  pendulum: <><path d="M12 2v0M4 3h16M12 3l5 12" /><circle cx="17.5" cy="17" r="3" /></>,
  resonance: <path d="M2 12h3l2-6 3 12 3-14 3 16 2-8h4" />,
  'shear-building': <><path d="M5 21V4h14v17M3 21h18M5 9h14M5 15h14" /><path d="M2 6l2 0M20 6l2 0" /></>,
  earthquake: <path d="M2 14l3-2 2 4 3-9 3 12 2-8 2 3 5-1M3 21h18" />,
  machine: <><rect x="6" y="4" width="12" height="8" rx="1" /><path d="M9 4V2m6 2V2M3 22h18M5 16h14v6H5zM12 12v4" /></>,
  structure: <><path d="M3 20h18M5 20V9h14v11M5 9l7-5 7 5" /><path d="M5 20l14-11M19 20L5 9" /></>,
  equilibrium: <><path d="M12 4v16M5 20h14M3 8l9-2 9 2" /><path d="M3 8l-1 5h4zM21 8l-1 5h4z" transform="translate(-1 0)" /></>,
  'influence-line': <><path d="M2 18h20M4 18l16-1M3 8l5 6 5-9 4 7 4-3" /><circle cx="12" cy="5" r="0.8" /></>,
  'cable-arch': <><path d="M3 20h18M3 4c3 12 15 12 18 0" /><path d="M7 20V9m10 11V9M12 13v7" /></>,
  element: <><rect x="6" y="6" width="12" height="12" /><path d="M3 12h3m12 0h3M12 3v3m0 12v3M18 6l-2 2m-8 8l-2 2" /></>,
  'tensile-test': <><path d="M12 2v5M12 17v5M9 7h6v10H9z" /><path d="M10 11l4 2" /></>,
  buckling: <><path d="M12 3v3c-3 3 3 6 0 9s0 3 0 6M7 21h10M7 3h10" /></>,
  section: <><path d="M5 4h14v4h-5v8h5v4H5v-4h5V8H5z" /></>,
  hydrostatic: <><path d="M4 4v16h16M4 8c3-2 5 2 8 0s5 2 8 0" /><path d="M8 14h6M8 17h10M8 11h2" /></>,
  buoyancy: <><path d="M4 12l2 6h12l2-6zM12 3v9M12 4l5 6h-5" /><path d="M2 21c3-2 5 2 8 0s5 2 8 0s2 0 4 0" /></>,
  'pipe-flow': <><path d="M2 8h8v8H2M14 8h8M14 16h8M10 8l4 0M10 16l4 0" /><path d="M10 6h4v12h-4z" /></>,
  'open-channel': <><path d="M3 8l3 12h12l3-12" /><path d="M5 13c3-2 5 2 7 0s5 2 7 0" /></>,
  'soil-stress': <><path d="M12 3v7M9 7l3 3 3-3" /><path d="M3 14h18M3 18h18M3 22h18M6 14v8M12 14v8M18 14v8" /></>,
  'mohr-coulomb': <><path d="M3 20h18M3 20L20 5M3 17a9 9 0 0 1 9-9" /><circle cx="9" cy="17" r="0.8" /></>,
  consolidation: <><path d="M4 4h16M12 4v6M7 10h10v3H7z" /><path d="M5 17h14M5 21h14" /></>,
  seepage: <><path d="M3 9h7l0 8H3M14 9h7M14 17h7M10 9v8" /><path d="M5 20c4 3 12 3 16 0" /></>,
  rigging: <><path d="M12 2v4M12 6l-7 8M12 6l7 8M4 14h16v6H4z" /><circle cx="12" cy="17" r="0.8" /></>,
  'crane-stability': <><path d="M3 20h18M6 20v-4h9v4M8 16l10-11M18 5v6" /><path d="M16.5 11h3v3h-3z" /></>,
  'dynamic-lifting': <><path d="M4 3h16M12 3v4l-2 1.5 4 2-4 2 4 2-2 1.5" /><path d="M8.5 16h7v5h-7z" /><path d="M4 17v3M20 17v3" /></>,
  'lifted-element': <><path d="M12 2v3M12 5L6.5 11M12 5l5.5 6" /><path d="M3 11h18v4H3z" /><path d="M3 20c2-2 4.5-2 6 0s4 2 6 0 4-2 6 0" /></>,
  slope: <><path d="M2 20h20M4 8l10 8v4M4 8h5" /><path d="M9 8a8 8 0 0 1 7 6" /></>,
}

export function RoomIcon({ slug }: { slug: string }) {
  return (
    <svg className="room-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {P[slug] ?? <rect x="5" y="5" width="14" height="14" rx="2" />}
    </svg>
  )
}
