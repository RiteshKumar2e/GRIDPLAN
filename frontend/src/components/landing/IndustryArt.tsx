// Original technical line drawings for the industry cards (no stock imagery).
const S = { fill: 'none', stroke: '#87364B', strokeWidth: 1.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const F = { fill: '#641C32' }
const G = { stroke: '#D6CABB', strokeWidth: 1 }

function Frame({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <svg viewBox="0 0 240 140" className="h-auto w-full" role="img" aria-label={label}>
      {[40, 80, 120, 160, 200].map((x) => <line key={x} x1={x} y1="8" x2={x} y2="132" {...G} strokeDasharray="2 4" />)}
      {children}
    </svg>
  )
}

/** Hot strip passing through a pair of rolling-mill stands. */
export function SteelArt() {
  return (
    <Frame label="Line drawing of a hot steel slab passing through rolling-mill stands">
      <path d="M14 86h70l20-6h122" {...S} />
      <path d="M14 98h70l20-6h122" {...S} />
      <rect x="24" y="86" width="56" height="12" {...F} opacity="0.9" />
      {[104, 168].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="64" r="15" {...S} />
          <circle cx={cx} cy="64" r="3" {...F} />
          <circle cx={cx} cy="118" r="15" {...S} />
          <circle cx={cx} cy="118" r="3" {...F} />
          <path d={`M${cx - 22} 40v98M${cx + 22} 40v98`} {...S} strokeOpacity="0.5" />
        </g>
      ))}
      <path d="M36 72c2-6-2-10 0-16M50 72c2-6-2-10 0-16M64 72c2-6-2-10 0-16" {...S} strokeOpacity="0.6" />
    </Frame>
  )
}

/** Stamping press forming a bracket. */
export function AutomotiveArt() {
  return (
    <Frame label="Line drawing of a stamping press forming a metal bracket">
      <path d="M60 128V20h120v108" {...S} />
      <path d="M52 128h136" {...S} />
      <rect x="84" y="30" width="72" height="14" {...S} />
      <path d="M120 44v18" {...S} />
      <rect x="92" y="62" width="56" height="12" {...F} />
      <path d="M86 108h68v8H86z" {...S} />
      <path d="M96 100h16l6-8h4l6 8h16" {...S} strokeWidth={2} />
      <path d="M196 92h28M196 92l-6-4M196 92l-6 4" {...S} strokeOpacity="0.6" />
    </Frame>
  )
}

/** Machining centre spindle following a toolpath across a workpiece. */
export function MachineryArt() {
  return (
    <Frame label="Line drawing of a machining spindle following a toolpath on a workpiece">
      <path d="M40 112l40-18h132l-40 18z" {...S} />
      <path d="M40 112v12h132v-12M172 124l40-18v-12" {...S} />
      <path d="M78 104l14-6h24l-14 6h24l14-6h24l-14 6h24" {...S} strokeDasharray="3 3" />
      <rect x="138" y="18" width="24" height="40" {...S} />
      <path d="M150 58v20" {...S} />
      <path d="M146 78h8l-4 10z" {...F} />
      <circle cx="150" cy="96" r="2.5" {...F} />
    </Frame>
  )
}

/** Sheet with nested parts and a cutting path. */
export function FabricationArt() {
  return (
    <Frame label="Line drawing of a steel sheet with nested parts and a cutting path">
      <rect x="22" y="18" width="196" height="104" {...S} />
      <circle cx="58" cy="52" r="20" {...S} />
      <circle cx="58" cy="52" r="6" {...S} />
      <path d="M96 32h44v20h-24v40H96z" {...S} />
      <path d="M152 32h48v36h-48z" {...S} />
      <path d="M38 88h40v20H38z" {...S} />
      <path d="M128 80h72v28h-72z" {...F} opacity="0.85" />
      <path d="M22 70c30 0 40 30 76 30s40-40 120-40" {...S} strokeDasharray="4 4" strokeOpacity="0.55" />
    </Frame>
  )
}

/** Site load profile with work moved out of the peak window. */
export function EnergyArt() {
  return (
    <Frame label="Line drawing of a site load profile with demand moved out of the peak window">
      <rect x="120" y="14" width="56" height="112" fill="#641C32" fillOpacity="0.07" />
      <path d="M14 120h212" {...G} />
      <path d="M14 96h26v-34h30v-22h30v40h20v-12h36v20h30v-28h40" {...S} strokeDasharray="4 4" strokeOpacity="0.55" />
      <path d="M14 70h26v-18h30v-16h30v34h20v36h36V82h30V52h40" {...S} strokeWidth={2} />
      <path d="M132 64v16M132 80l-4-5M132 80l4-5" {...S} />
      <text x="124" y="24" fontFamily="'IBM Plex Mono',monospace" fontSize="9" fill="#641C32">PEAK</text>
    </Frame>
  )
}
