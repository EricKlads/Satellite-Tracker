import {
  degreesLat,
  degreesLong,
  eciToEcf,
  eciToGeodetic,
  gstime,
  json2satrec,
  propagate,
  type EciVec3,
  type OMMJsonObject,
  type SatRec,
} from 'satellite.js';

export interface Sat {
  name: string;
  noradId: number;
  satrec: SatRec;
  /** Orbital period in minutes. */
  periodMin: number;
}

export interface SatState {
  /** Earth-fixed position in metres (Cesium's fixed frame). */
  ecf: { x: number; y: number; z: number };
  latDeg: number;
  lonDeg: number;
  altKm: number;
  speedKmS: number;
}

export function toSats(records: OMMJsonObject[]): Sat[] {
  const sats: Sat[] = [];
  for (const r of records) {
    try {
      const satrec = json2satrec(r);
      if (satrec.error) continue;
      sats.push({
        name: r.OBJECT_NAME,
        noradId: Number(r.NORAD_CAT_ID),
        satrec,
        // satrec.no is mean motion in rad/min
        periodMin: (2 * Math.PI) / satrec.no,
      });
    } catch {
      // skip malformed records
    }
  }
  return sats;
}

type Vec = EciVec3<number>;

/** Inertial position/velocity (km, km/s) at `date`, or null if propagation failed (e.g. decayed). */
function eciAt(sat: Sat, date: Date): { position: Vec; velocity: Vec } | null {
  // satellite.js v5 returns `false` members on failure, v6 returns null.
  const pv = propagate(sat.satrec, date) as { position?: Vec | false; velocity?: Vec | false } | null;
  if (!pv || !pv.position || !pv.velocity) return null;
  const { x, y, z } = pv.position;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) return null;
  return { position: pv.position, velocity: pv.velocity };
}

export function stateAt(sat: Sat, date: Date, gmst = gstime(date)): SatState | null {
  const eci = eciAt(sat, date);
  if (!eci) return null;
  const ecfKm = eciToEcf(eci.position, gmst);
  const geo = eciToGeodetic(eci.position, gmst);
  const v = eci.velocity;
  return {
    ecf: { x: ecfKm.x * 1000, y: ecfKm.y * 1000, z: ecfKm.z * 1000 },
    latDeg: degreesLat(geo.latitude),
    lonDeg: degreesLong(geo.longitude),
    altKm: geo.height,
    speedKmS: Math.hypot(v.x, v.y, v.z),
  };
}

/**
 * Sample one full orbit starting at `date`. All points are rotated into the
 * Earth-fixed frame using the *current* GMST, so the path is the closed orbital
 * ellipse as it sits in space right now (passing through the satellite), rather
 * than a ground-track spiral.
 */
export function orbitPath(sat: Sat, date: Date, samples = 180): { x: number; y: number; z: number }[] {
  const gmst = gstime(date);
  const stepMs = (sat.periodMin * 60_000) / samples;
  const pts: { x: number; y: number; z: number }[] = [];
  for (let i = 0; i <= samples; i++) {
    const eci = eciAt(sat, new Date(date.getTime() + i * stepMs));
    if (!eci) continue;
    const p = eciToEcf(eci.position, gmst);
    pts.push({ x: p.x * 1000, y: p.y * 1000, z: p.z * 1000 });
  }
  return pts;
}

export { gstime };
