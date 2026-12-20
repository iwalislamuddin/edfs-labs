import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { roomBySlug } from './catalog'
import Lobby from './ui/Lobby'
import LangSwitch from './ui/LangSwitch'
import AccountChip from './ui/AccountChip'
import { lang, t } from './i18n'

// Satu Room = satu modul yang dimuat saat dibuka.
const ROOMS: Record<string, React.LazyExoticComponent<React.ComponentType<{ query: string; onQuery: (q: string) => void }>>> = {
  spring: lazy(() => import('./rooms/spring/SpringRoom')),
  pendulum: lazy(() => import('./rooms/pendulum/PendulumRoom')),
  structure: lazy(() => import('./rooms/structure/StructureRoom')),
  'influence-line': lazy(() => import('./rooms/influence-line/InfluenceRoom')),
  element: lazy(() => import('./rooms/element/ElementRoom')),
  section: lazy(() => import('./rooms/section/SectionRoom')),
  buckling: lazy(() => import('./rooms/buckling/BucklingRoom')),
  'tensile-test': lazy(() => import('./rooms/tensile-test/TensileRoom')),
  'shear-building': lazy(() => import('./rooms/shear-building/ShearBuildingRoom')),
  earthquake: lazy(() => import('./rooms/earthquake/EarthquakeRoom')),
  machine: lazy(() => import('./rooms/machine/MachineRoom')),
  resonance: lazy(() => import('./rooms/resonance/ResonanceRoom')),
  sloshing: lazy(() => import('./rooms/sloshing/SloshingRoom')),
  hysteresis: lazy(() => import('./rooms/hysteresis/HysteresisRoom')),
  hydrostatic: lazy(() => import('./rooms/hydrostatic/HydrostaticRoom')),
  buoyancy: lazy(() => import('./rooms/buoyancy/BuoyancyRoom')),
  'pipe-flow': lazy(() => import('./rooms/pipe-flow/PipeFlowRoom')),
  'open-channel': lazy(() => import('./rooms/open-channel/OpenChannelRoom')),
  'mohr-coulomb': lazy(() => import('./rooms/mohr-coulomb/MohrCoulombRoom')),
  equilibrium: lazy(() => import('./rooms/equilibrium/EquilibriumRoom')),
  consolidation: lazy(() => import('./rooms/consolidation/ConsolidationRoom')),
  seepage: lazy(() => import('./rooms/seepage/SeepageRoom')),
  slope: lazy(() => import('./rooms/slope/SlopeRoom')),
  'soil-stress': lazy(() => import('./rooms/soil-stress/SoilStressRoom')),
  'cable-arch': lazy(() => import('./rooms/cable-arch/CableArchRoom')),
  rigging: lazy(() => import('./rooms/rigging/RiggingRoom')),
  'dynamic-lifting': lazy(() => import('./rooms/dynamic-lifting/DynamicLiftingRoom')),
  'crane-stability': lazy(() => import('./rooms/crane-stability/CraneStabilityRoom')),
  'lifted-element': lazy(() => import('./rooms/lifted-element/LiftedElementRoom')),
}

/** Rute hash: #/<room>?<query>. (Saat deploy: pindah ke path /<room> dengan fallback SPA.) */
function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '')
  const [path, query = ''] = raw.split('?')
  return { path, query }
}

export default function App() {
  const [route, setRoute] = useState(parseHash)
  useEffect(() => {
    const on = () => setRoute(parseHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  const onQuery = useCallback(
    (q: string) => history.replaceState(null, '', `#/${route.path}${q ? `?${q}` : ''}`),
    [route.path],
  )

  const found = route.path ? roomBySlug(route.path) : null
  useEffect(() => {
    document.title = found ? `Room ${found.room.name} — EDFS Labs` : 'EDFS Labs — Edifisia'
    window.scrollTo(0, 0)
    document.documentElement.lang = lang
  }, [route.path]) // eslint-disable-line react-hooks/exhaustive-deps

  const Room = ROOMS[route.path]
  return (
    <>
      <div className="corner">
        <AccountChip />
        <LangSwitch />
      </div>
      {Room ? (
        <Suspense fallback={<div className="loading">{t('Memuat Room…', 'Loading Room…')}</div>}>
          <Room key={route.path} query={route.query} onQuery={onQuery} />
        </Suspense>
      ) : (
        <Lobby />
      )}
    </>
  )
}
