import { Canvas, useFrame } from '@react-three/fiber'
import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Group, InstancedMesh } from 'three'
import { Color, Object3D } from 'three'

/**
 * A small 3D "schedule skyline" for the portfolio card: a 12 × 4 grid of bars whose
 * heights breathe like a load curve. The whole grid tilts toward the pointer.
 * Lazy-loaded so three.js never lands in the main bundle.
 */
const COLS = 12
const ROWS = 4
const PALETTE = ['#F7F2E9', '#E3C5CE', '#C78296', '#9B3E5A']

function Bars() {
  const group = useRef<Group>(null)
  const mesh = useRef<InstancedMesh>(null)
  const dummy = useMemo(() => new Object3D(), [])
  useLayoutEffect(() => {
    const m = mesh.current
    if (!m) return
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) m.setColorAt(r * COLS + c, new Color(PALETTE[(r + c) % PALETTE.length]))
    if (m.instanceColor) m.instanceColor.needsUpdate = true
  }, [])

  useFrame(({ clock, pointer }) => {
    const t = clock.getElapsedTime()
    const m = mesh.current
    if (!m) return
    let i = 0
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        // Two overlapping waves: a daily peak plus a ripple, like shifted production load.
        const h = 0.25 + 0.75 * (0.5 + 0.5 * Math.sin(c * 0.55 - t * 1.4 + r * 0.6)) * (0.6 + 0.4 * Math.cos(t * 0.7 + c * 0.3))
        dummy.position.set((c - (COLS - 1) / 2) * 0.32, h / 2 - 0.5, (r - (ROWS - 1) / 2) * 0.32)
        dummy.scale.set(1, h, 1)
        dummy.updateMatrix()
        m.setMatrixAt(i, dummy.matrix)
        i++
      }
    }
    m.instanceMatrix.needsUpdate = true
    const g = group.current
    if (g) {
      g.rotation.y += (pointer.x * 0.5 - 0.35 - g.rotation.y) * 0.06
      g.rotation.x += (-pointer.y * 0.25 + 0.42 - g.rotation.x) * 0.06
    }
  })

  return (
    <group ref={group} position={[0, -0.18, 0]} scale={0.9}>
      <instancedMesh ref={mesh} args={[undefined, undefined, COLS * ROWS]}>
        <boxGeometry args={[0.22, 1, 0.22]} />
        <meshStandardMaterial roughness={0.45} metalness={0.1} />
      </instancedMesh>
    </group>
  )
}

export default function PromoScene() {
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ position: [0, 0.3, 4.4], fov: 36 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
      eventSource={typeof document !== 'undefined' ? document.body : undefined}
      eventPrefix="client"
    >
      <ambientLight intensity={0.9} />
      <directionalLight position={[3, 4, 2]} intensity={1.6} color="#FFF4EA" />
      <pointLight position={[-3, 1, 2]} intensity={6} color="#C78296" />
      <Bars />
    </Canvas>
  )
}
