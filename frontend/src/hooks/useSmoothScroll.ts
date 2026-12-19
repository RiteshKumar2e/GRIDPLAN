import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { reducedMotion } from '../animations/motion'

gsap.registerPlugin(ScrollTrigger)

/**
 * Lenis smooth scrolling for the public pages, driven by the GSAP ticker so ScrollTrigger
 * reveals stay in step with the eased scroll position. Off for reduced-motion users, and it
 * jumps (not glides) to the top on every route change.
 */
export function useSmoothScroll() {
  const lenis = useRef<Lenis | null>(null)
  const { pathname } = useLocation()

  useEffect(() => {
    if (reducedMotion()) return
    const instance = new Lenis({ lerp: 0.1, wheelMultiplier: 1, smoothWheel: true })
    lenis.current = instance
    instance.on('scroll', ScrollTrigger.update)
    const tick = (time: number) => instance.raf(time * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    return () => {
      gsap.ticker.remove(tick)
      gsap.ticker.lagSmoothing(500, 33) // GSAP's default
      instance.destroy()
      lenis.current = null
    }
  }, [])

  useEffect(() => {
    lenis.current?.scrollTo(0, { immediate: true, force: true })
  }, [pathname])
}
