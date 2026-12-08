// Teks Inggris untuk katalog (Zone & Room). Kunci: id Zone / slug Room.

export const zoneEn: Record<string, { name: string; tagline: string }> = {
  getaran: { name: 'Vibration & Dynamics', tagline: 'Foundations of structural dynamics and earthquakes' },
  struktur: { name: 'Statics & Structures', tagline: 'Forces, equilibrium, and 2D structural behavior' },
  material: { name: 'Materials & Elements', tagline: 'Stress, strain, and material strength' },
  fluida: { name: 'Fluids', tagline: 'Hydrostatics and hydraulics' },
  tanah: { name: 'Soil', tagline: 'Geotechnics from effective stress to slopes' },
}

export const roomEn: Record<string, string> = {
  spring: 'Tension, compression, horizontal, and rotational springs. Hooke’s law, period, amplitude, damping.',
  pendulum: 'Simple pendulum, large vs small angles, double pendulum (chaos), physical pendulum.',
  resonance: 'Harmonic force and base excitation: transient, resonance, Rd, phase, transmissibility.',
  'shear-building': '2–5 storey shear frame: mode shapes, effective mass, soft storey, ground-motion resonance.',
  earthquake: 'Synthetic ground motion, point-by-point response spectrum vs SNI 1726, base isolation.',
  machine: 'Rotating and reciprocating machines on a soil block or concrete table: start/stop through resonance.',
  structure: 'Beams, frames, gables, trusses: reactions, N-V-M diagrams, deflection.',
  equilibrium: 'Resultant and force polygon, moments, levers, Atwood pulley and block-and-tackle.',
  'influence-line': 'Moving loads, influence lines for beams & trusses, Müller–Breslau, T-truck and lane load.',
  'cable-arch': 'Parabolic cable, catenary, funicular polygon; three-hinged arch and thrust line.',
  element: '2D/3D stress–strain, principal stresses, Mohr’s circle.',
  'tensile-test': 'Steel tensile test: yielding & Lüders band, hardening, necking, unloading–reloading; seven materials; concrete compression & splitting.',
  buckling: 'Euler column buckling with 4 supports, higher modes, imperfection & Southwell plot, SNI 1729 column curves, elastica.',
  section: 'Centroid, moment of inertia, parallel-axis theorem, principal axes, biaxial bending stress, kern, shear VQ/Ib.',
  hydrostatic: 'Layered fluid pressure & piezometer, force and centre of pressure on gates, curved surfaces & radial gates.',
  buoyancy: 'Archimedes, draft, metacentre, righting-arm curve GZ, loll and capsizing.',
  'pipe-flow': 'Bernoulli, EGL/HGL, Darcy–Weisbach (Colebrook), cavitation at the crest, Venturi meter, parallel pipes.',
  'open-channel': 'Manning and normal depth, specific energy & critical flow, sills, hydraulic jump.',
  'soil-stress': 'Effective stress in layered soil, pore pressure, capillarity, Boussinesq pressure bulb (point, strip, rectangle).',
  'mohr-coulomb': 'Virtual direct shear and triaxial tests, failure envelope, c and φ, pore pressure.',
  consolidation: 'Terzaghi 1D consolidation, pore-pressure isochrones.',
  seepage: 'Seepage and flow net beneath a weir.',
  slope: 'Slip circle and slope factor of safety.',
}
