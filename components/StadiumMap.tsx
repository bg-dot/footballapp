import { geoNaturalEarth1, geoPath } from 'd3-geo'
import { feature } from 'topojson-client'
import type { FeatureCollection, Geometry } from 'geojson'
import land110m from 'world-atlas/land-110m.json'
import type { Topology, GeometryCollection } from 'topojson-specification'

export type StadiumPoint = {
  name: string
  city: string | null
  country: string | null
  lat: number
  lng: number
  matchCount: number
}

const W = 960
const H = 470

// Server component: the world outline and all projection math happen at
// render time, so the 100KB TopoJSON never reaches the client.
export default function StadiumMap({ points }: { points: StadiumPoint[] }) {
  const topo = land110m as unknown as Topology<{ land: GeometryCollection }>
  const land = feature(topo, topo.objects.land) as unknown as FeatureCollection<Geometry>

  const projection = geoNaturalEarth1().fitSize([W, H], land)
  const path = geoPath(projection)
  const landPath = path(land) ?? ''

  const dots = points
    .map(p => {
      const xy = projection([p.lng, p.lat])
      return xy ? { ...p, x: xy[0], y: xy[1] } : null
    })
    .filter((d): d is StadiumPoint & { x: number; y: number } => d !== null)

  return (
    <div style={{
      background: '#1e1e1e', border: '1px solid #2e2e2e', borderRadius: '6px',
      padding: '12px', marginBottom: '28px',
    }}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto', display: 'block' }} role="img" aria-label="Map of stadiums visited">
        <path d={landPath} fill="#262626" stroke="#3a3a3a" strokeWidth={0.5} />
        {dots.map(d => (
          <g key={d.name}>
            {/* soft glow behind each visited stadium */}
            <circle cx={d.x} cy={d.y} r={Math.min(6 + d.matchCount, 12)} fill="#c8782a" opacity={0.18} />
            <circle cx={d.x} cy={d.y} r={3.5} fill="#c8782a" stroke="#1a1a1a" strokeWidth={1}>
              <title>
                {`${d.name}${d.city ? `, ${d.city}` : ''}${d.country ? ` (${d.country})` : ''} — ${d.matchCount} ${d.matchCount === 1 ? 'match' : 'matches'}`}
              </title>
            </circle>
          </g>
        ))}
      </svg>
    </div>
  )
}
