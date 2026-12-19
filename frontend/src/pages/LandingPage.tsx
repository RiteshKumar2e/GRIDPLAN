import { gsap } from 'gsap'
import {
  ArrowDown, ArrowRight, BookOpen, CalendarClock, ClipboardList, Flag, Gauge, LayoutGrid, ShieldCheck, Sigma, Timer, Wrench, Zap,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { Plus } from 'lucide-react'
import { A11y, Autoplay, Keyboard, Pagination } from 'swiper/modules'
import { Swiper, SwiperSlide } from 'swiper/react'
import 'swiper/css'
import 'swiper/css/pagination'
import { reducedMotion } from '../animations/motion'
import { AutomotiveArt, EnergyArt, FabricationArt, MachineryArt, SteelArt } from '../components/landing/IndustryArt'
import { BASELINE_RULE, BASE_COST, OPT_COST, TOTAL_UNITS, PEAK_RATIO, RESCHEDULE_EVENTS, SAVING_PCT, SCENARIOS, inr, type ScenarioMetric } from '../components/landing/data'
import { CtaLink, DEMO_HREF, Eyebrow, Section, SectionHeading, useScrollReveal } from '../components/landing/primitives'
import { CompareSchedules, HeroSchedule, RescheduleCompare, TariffDay } from '../components/landing/ScheduleViz'
import { API_DOCS_URL, PublicLayout } from '../components/layout/PublicChrome'
import { SUPPORT_EMAIL } from '../components/layout/Footer'
import { usePageMeta } from '../hooks/useUi'
import { useAuth } from '../store/auth'

export default function LandingPage() {
  usePageMeta('', 'GRIDPLAN schedules production orders on the right machines at the right time, so energy-intensive work runs in cheaper tariff periods without missing deadlines.')
  const root = useRef<HTMLDivElement>(null)
  useScrollReveal(root)

  return (
    <PublicLayout footer>
      <div ref={root}>
        <Hero />
        <Challenge />
        <Explore />
        <Resources />
        <Faq />
      </div>
    </PublicLayout>
  )
}

function ProductPageFrame({ eyebrow, title, lead, children }: { eyebrow: string; title: string; lead: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  useScrollReveal(root)
  return (
    <PublicLayout footer>
      <div ref={root}>
        <header className="bg-grid border-b border-line">
          <div className="mx-auto max-w-[1200px] px-5 pb-12 pt-14 sm:px-8 sm:pb-16 sm:pt-20">
            <nav aria-label="Breadcrumb" className="mb-6 text-xs text-ink-2">
              <ol className="flex items-center gap-1.5">
                <li><Link to="/" className="hover:text-ink hover:underline">GRIDPLAN</Link></li>
                <li aria-hidden>/</li>
                <li aria-current="page" className="text-ink">{eyebrow}</li>
              </ol>
            </nav>
            <Eyebrow>{eyebrow}</Eyebrow>
            <h1 className="mt-5 max-w-3xl text-[clamp(2rem,6vw,3.4rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-balance text-ink">{title}</h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">{lead}</p>
          </div>
        </header>
        {children}
      </div>
    </PublicLayout>
  )
}

// ------------------------------------------------------------------ home: explore the product
const EXPLORE: { icon: LucideIcon; to: string; t: string; d: string }[] = [
  { icon: LayoutGrid, to: '/platform', t: 'Platform', d: 'Production orders, machines and time-of-day tariffs managed in one planning workspace.' },
  { icon: ClipboardList, to: '/how-it-works', t: 'How it Works', d: 'Four steps from plant data to an optimized schedule, and how it adapts when plans change.' },
  { icon: Sigma, to: '/optimization', t: 'Optimization', d: 'The CP-SAT model: objective, decision variables and constraints, with scenario comparison.' },
  { icon: Flag, to: '/solutions', t: 'Solutions', d: 'How energy-intensive industries such as steel, automotive and fabrication use tariff-aware scheduling.' },
]

function Explore() {
  return (
    <Section label="Explore GRIDPLAN">
      <SectionHeading eyebrow="Explore" title="One scheduling workflow, four angles.">
        <p className="mt-4 text-lg leading-relaxed text-ink-2">Each part of GRIDPLAN has its own page. Start wherever your question is.</p>
      </SectionHeading>
      <ul className="mt-12 grid gap-px overflow-hidden rounded-[6px] border border-line bg-line sm:grid-cols-2">
        {EXPLORE.map(({ icon: Icon, to, t, d }) => (
          <li key={to} data-reveal>
            <Link to={to} className="group flex h-full items-start gap-5 bg-surface p-6 transition-colors hover:bg-ivory sm:p-8">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-[4px] border border-line bg-ivory text-primary"><Icon className="size-5" aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold text-ink">{t}</span>
                <span className="mt-1.5 block text-sm leading-relaxed text-ink-2">{d}</span>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                  Open {t}<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  )
}

export function PlatformPage() {
  usePageMeta('Platform', 'Explore GRIDPLAN production planning, machine management, and energy tariff management in one scheduling platform.')
  return (
    <ProductPageFrame eyebrow="Platform" title="Plan production, machines and energy in one workspace."
      lead="Production orders, machine constraints and hourly electricity tariffs live together, so every schedule is built on current plant data.">
      <Platform />
      <PlatformCapabilities />
      <FinalCta />
    </ProductPageFrame>
  )
}

export function HowItWorksPage() {
  usePageMeta('How It Works', 'See how GRIDPLAN configures plant data, optimizes production schedules, evaluates outcomes, and reschedules around change.')
  return (
    <ProductPageFrame eyebrow="How it Works" title="From plant data to an optimized schedule."
      lead="Configure the plant once, run the optimizer, review the result, and reschedule when a machine fails or an urgent order arrives.">
      <HowItWorks />
      <Rescheduling />
      <FinalCta />
    </ProductPageFrame>
  )
}

export function OptimizationOverviewPage() {
  usePageMeta('Optimization', 'Learn how GRIDPLAN uses CP-SAT mathematical optimization to schedule production around machine, deadline, and energy constraints.')
  return (
    <ProductPageFrame eyebrow="Optimization" title="A mathematical model, not a rule of thumb."
      lead="GRIDPLAN formulates scheduling as a constraint program and solves it with Google OR-Tools CP-SAT, then compares scenarios side by side.">
      <Engine />
      <Scenarios />
      <FinalCta />
    </ProductPageFrame>
  )
}

export function SolutionsPage() {
  usePageMeta('Solutions', 'Explore GRIDPLAN applications for steel, automotive components, industrial machinery, fabrication, and energy-intensive manufacturing.')
  return (
    <ProductPageFrame eyebrow="Solutions" title="Built for energy-intensive manufacturing."
      lead="Where large loads meet time-of-day tariffs, moving the same work to cheaper hours lowers the energy bill without missing deadlines.">
      <Industries />
      <FinalCta />
    </ProductPageFrame>
  )
}

// ------------------------------------------------------------------ A. hero
function Hero() {
  const text = useRef<HTMLDivElement>(null)
  const { status } = useAuth()
  useEffect(() => {
    if (!text.current || reducedMotion()) return
    const ctx = gsap.context(() => {
      gsap.fromTo('[data-hero]', { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out', stagger: 0.09, delay: 0.1, clearProps: 'transform' })
    }, text)
    return () => ctx.revert()
  }, [])
  return (
    <section aria-labelledby="hero-title" className="bg-grid relative border-b border-line">
      <div className="mx-auto grid max-w-[1200px] items-center gap-12 px-5 pb-20 pt-14 sm:px-8 sm:pt-20 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14 lg:pb-28">
        <div ref={text}>
          <div data-hero><Eyebrow>Production scheduling · Energy optimization</Eyebrow></div>
          <h1 id="hero-title" data-hero className="mt-6 text-[clamp(2.25rem,8vw,2.75rem)] font-semibold leading-[1.02] tracking-[-0.035em] text-ink sm:text-6xl lg:text-[4.1rem]">
            Production,<br /><span className="text-primary">Scheduled Smarter.</span>
          </h1>
          <p data-hero className="mt-6 max-w-xl text-lg leading-relaxed text-ink-2">
            Balance production deadlines, machine capacity, and dynamic electricity tariffs with optimized manufacturing schedules.
          </p>
          <div data-hero className="mt-8 flex flex-col gap-3 sm:flex-row">
            <CtaLink to="/platform">Explore the Platform</CtaLink>
            {SUPPORT_EMAIL
              ? <CtaLink to={DEMO_HREF} variant="outline" icon={null}>Request a Demo</CtaLink>
              : <CtaLink to={status === 'authenticated' ? '/overview' : '/register'} variant="outline" icon={null}>
                  {status === 'authenticated' ? 'Open workspace' : 'Create an account'}
                </CtaLink>}
          </div>
          <p data-hero className="mt-6 font-mono text-xs uppercase tracking-[0.12em] text-ink-2">
            Optimize production · Reduce energy costs · Deliver on time
          </p>
        </div>
        <div data-reveal data-promo-anchor className="min-w-0">
          <HeroSchedule />
          <p className="mt-3 text-xs text-ink-2">
            Eight orders on four machines under a time-of-day tariff. Toggle to compare a rule-based baseline (earliest due date, as soon as released) with the optimized plan.
          </p>
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ B. challenge
const CHALLENGES = [
  ['Tariffs change through the day', 'Time-of-day pricing makes the same kilowatt-hour cost very different at 03:00 and at 19:00.'],
  ['Peak hours inflate operating cost', 'A furnace or press running through the evening peak can cost more than twice as much as the same run overnight.'],
  ['Deadlines are not negotiable', 'Shifting work to cheap hours only helps if every order still ships on time.'],
  ['Machines limit flexibility', 'Capacity, operating hours, compatibility and maintenance windows narrow the options for every order.'],
  ['Manual planning cannot weigh it all', 'A spreadsheet cannot balance thousands of start-time and machine combinations against price, power and deadlines at once.'],
]

function Challenge() {
  return (
    <Section id="challenge" label="The challenge" className="bg-surface">
      <div className="grid gap-14 lg:grid-cols-2 lg:gap-20">
        <div>
          <SectionHeading eyebrow="The challenge" title="Production decisions have an energy cost.">
            <p>
              When an order runs decides what it costs. Under a typical industrial time-of-day tariff, the most expensive hour costs{' '}
              <strong className="font-semibold text-ink">{PEAK_RATIO.toFixed(1)}×</strong> the cheapest one.
            </p>
          </SectionHeading>
          <div data-reveal className="mt-10 rounded-[6px] border border-line bg-ivory p-5">
            <div className="mb-4 flex items-baseline justify-between gap-4">
              <p className="text-sm font-semibold text-ink">Hourly electricity price, one day</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-2">Demo tariff · ₹/kWh</p>
            </div>
            <TariffDay />
          </div>
        </div>
        <ol className="border-t border-ink/80">
          {CHALLENGES.map(([t, d], i) => (
            <li key={t} data-reveal className="grid grid-cols-[3rem_minmax(0,1fr)] gap-4 border-b border-line py-6">
              <span className="font-mono text-sm text-primary-2">{String(i + 1).padStart(2, '0')}</span>
              <div>
                <h3 className="text-lg font-semibold text-ink">{t}</h3>
                <p className="mt-1.5 leading-relaxed text-ink-2">{d}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </Section>
  )
}

// ------------------------------------------------------------------ C. platform
const INPUTS: [LucideIcon, string, string][] = [
  [ClipboardList, 'Production orders', 'Quantity, product, priority'],
  [CalendarClock, 'Machine availability', 'Operating hours, compatibility'],
  [Timer, 'Production durations', 'Processing time and capacity'],
  [Flag, 'Delivery deadlines', 'Release and due times'],
  [Zap, 'Tariff windows', 'Peak, normal and off-peak prices'],
  [Wrench, 'Maintenance periods', 'Planned and breakdown windows'],
  [Gauge, 'Power constraints', 'Site maximum load in kW'],
]
const OUTPUTS = [
  'A machine and start time for every order',
  'Energy cost against an energy-agnostic baseline',
  'Deadline compliance and machine utilization',
  'Unscheduled orders, each with a reason',
]

function Platform() {
  return (
    <Section label="Introducing GRIDPLAN">
      <SectionHeading eyebrow="Introducing GRIDPLAN" title="One schedule. Multiple constraints. Better decisions.">
        <p>GRIDPLAN brings every input that shapes a production plan into one model, and returns a single schedule that respects all of them while minimising energy cost.</p>
      </SectionHeading>
      <div className="mt-14 grid items-stretch gap-4 lg:grid-cols-[minmax(0,1.15fr)_2.5rem_minmax(0,0.9fr)_2.5rem_minmax(0,1fr)]">
        <div data-reveal className="rounded-[6px] border border-line bg-surface">
          <p className="border-b border-line px-5 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-2">Inputs</p>
          <ul className="divide-y divide-line">
            {INPUTS.map(([Icon, t, d]) => (
              <li key={t} className="flex items-center gap-3.5 px-5 py-3">
                <Icon className="size-4 shrink-0 text-primary-2" aria-hidden />
                <span className="min-w-0">
                  <span className="block text-sm font-medium text-ink">{t}</span>
                  <span className="block text-xs text-ink-2">{d}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <Connector />
        <div data-reveal className="flex flex-col justify-between rounded-[6px] bg-[#171717] p-6 text-white">
          <div>
            <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-white/60">Constraint model</p>
            <p className="mt-3 text-2xl font-semibold tracking-tight">CP-SAT optimizer</p>
            <p className="mt-2 text-sm leading-relaxed text-white/70">Google OR-Tools searches every feasible combination of machine and start time and proves when no cheaper plan exists.</p>
          </div>
          <dl className="mt-8 space-y-2.5 font-mono text-xs">
            {[['Decide', 'machine · start · run'], ['Respect', 'every hard constraint'], ['Minimise', 'Σ power × price']].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-t border-white/10 pt-2.5">
                <dt className="text-white/60">{k}</dt><dd className="text-right">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <Connector />
        <div data-reveal className="flex flex-col rounded-[6px] border border-line bg-surface">
          <p className="border-b border-line px-5 py-3 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-2">Optimized schedule</p>
          <ul className="flex-1 space-y-4 p-5">
            {OUTPUTS.map((o) => (
              <li key={o} className="flex gap-3 text-sm text-ink">
                <span aria-hidden className="mt-1.5 size-1.5 shrink-0 bg-primary" />{o}
              </li>
            ))}
          </ul>
          <div className="m-5 mt-0 grid grid-cols-2 gap-3 rounded-[4px] bg-ivory p-4">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-2">Illustrative cost</p>
              <p className="num mt-1 text-lg font-semibold text-ink">{inr(OPT_COST)}</p>
            </div>
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-2">vs. baseline plan</p>
              <p className="num mt-1 text-lg font-semibold text-success">−{SAVING_PCT.toFixed(1)} %</p>
            </div>
          </div>
        </div>
      </div>
    </Section>
  )
}

function PlatformCapabilities() {
  const capabilities = [
    { Icon: ClipboardList, title: 'Production planning', description: 'Organize orders by product, quantity, release time, priority, and delivery deadline.' },
    { Icon: CalendarClock, title: 'Machine management', description: 'Model capacity, operating hours, compatible work, and planned maintenance windows.' },
    { Icon: Zap, title: 'Energy tariff management', description: 'Represent peak, normal, and off-peak prices alongside site power limits.' },
  ]
  return (
    <Section label="Platform capabilities" className="bg-surface">
      <SectionHeading eyebrow="Platform capabilities" title="Bring plant planning inputs together.">
        <p>Keep the operational details that shape a feasible production plan connected to the energy costs that shape a better one.</p>
      </SectionHeading>
      <ul className="mt-10 grid gap-4 md:grid-cols-3">
        {capabilities.map(({ Icon, title, description }) => (
          <li key={title} data-reveal className="rounded-[6px] border border-line bg-ivory p-6">
            <Icon className="size-5 text-primary-2" aria-hidden />
            <h3 className="mt-4 text-lg font-semibold text-ink">{title}</h3>
            <p className="mt-2 text-sm leading-relaxed text-ink-2">{description}</p>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function Connector() {
  return (
    <div aria-hidden className="flex items-center justify-center text-line-strong">
      <ArrowRight className="hidden size-5 lg:block" />
      <ArrowDown className="size-5 lg:hidden" />
    </div>
  )
}

// ------------------------------------------------------------------ D. how it works
const STEPS = [
  { n: '01', t: 'Configure', d: 'Define machines, production orders, deadlines, maintenance windows and electricity tariffs, or import orders from CSV.', to: '/orders', link: 'Production orders' },
  { n: '02', t: 'Optimize', d: 'Generate a schedule with mathematical optimization. Every run reports whether the result is proven optimal or only feasible.', to: '/workspace/optimization', link: 'Optimization' },
  { n: '03', t: 'Evaluate', d: 'Compare energy cost, cost by tariff period, machine utilization and deadline compliance against a baseline plan.', to: '/reports', link: 'Reports' },
  { n: '04', t: 'Reschedule', d: 'When tariffs or shop-floor conditions change, re-plan the remaining work while finished and running work stays fixed.', to: '/rescheduling', link: 'Rescheduling' },
]

function HowItWorks() {
  return (
    <Section label="How it works" className="bg-surface">
      <SectionHeading eyebrow="How it works" title="From plant data to an optimized plan in four steps." />
      <ol className="mt-14 grid border-t-2 border-ink sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.n} data-reveal className={`flex flex-col border-line py-7 sm:px-6 ${i > 0 ? 'border-t sm:border-t-0' : ''} ${i % 2 === 1 ? 'sm:border-l' : ''} ${i >= 2 ? 'sm:border-t lg:border-t-0' : ''} ${i === 2 ? 'lg:border-l' : ''} ${i === 0 ? 'sm:pl-0' : ''}`}>
            <span className="font-mono text-sm text-primary-2">{s.n}</span>
            <h3 className="mt-3 text-xl font-semibold text-ink">{s.t}</h3>
            <p className="mt-2 flex-1 leading-relaxed text-ink-2">{s.d}</p>
            <Link to={s.to} className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline underline-offset-4">
              {s.link}<ArrowRight className="size-3.5" aria-hidden />
            </Link>
          </li>
        ))}
      </ol>
    </Section>
  )
}

// ------------------------------------------------------------------ E. optimization engine
const CONSTRAINTS: [string, string][] = [
  ['Production deadlines', 'end(j) ≤ deadline(j)'],
  ['Release times', 'start(j) ≥ release(j)'],
  ['Machine availability', 'run within operating hours'],
  ['Machine capacity', 'dur(j) = ⌈q(j) / cap(m)⌉'],
  ['Job duration', 'end(j) = start(j) + dur(j)'],
  ['Maintenance windows', 'no work inside blocked intervals'],
  ['No overlapping work', 'NoOverlap(intervals on m)'],
  ['Production dependencies', 'start(j) ≥ end(i) for i → j'],
  ['Site power limit', 'Σ P(j)·x(j,t) ≤ Pmax  ∀ t'],
]

function Engine() {
  return (
    <section aria-label="Optimization engine" className="bg-grid-dark border-b border-primary-deep bg-primary-deep text-ivory">
      <div className="mx-auto max-w-[1200px] px-5 py-14 sm:px-8 sm:py-20 lg:py-28">
        <div className="grid gap-14 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-16">
          <div>
            <SectionHeading tone="dark" eyebrow="Optimization engine" title="Scheduling driven by mathematical optimization.">
              <p>
                GRIDPLAN formulates the plan as a constraint programming model and solves it with Google OR-Tools CP-SAT. No machine learning,
                no guesswork: every schedule satisfies every hard constraint, and the solver reports when the result is proven optimal.
              </p>
            </SectionHeading>
            <div data-reveal className="mt-10 rounded-[6px] border border-ivory/15 bg-black/20 p-6">
              <p className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#D9B4BE]">Objective</p>
              <p className="mt-3 font-mono text-xl text-ivory sm:text-2xl" aria-label="Minimize C equals the sum over j and t of P of j times E of t times x of j t">
                min&nbsp;&nbsp;<i>C</i> = Σ<sub className="text-sm">j,t</sub> <i>P</i>(<i>j</i>) · <i>E</i>(<i>t</i>) · <i>x</i>(<i>j</i>,<i>t</i>)
              </p>
              <dl className="mt-5 grid gap-2 border-t border-ivory/10 pt-4 text-sm">
                {[['P(j)', 'Power consumption of production job j (kW)'], ['E(t)', 'Electricity tariff in time slot t (₹/kWh)'], ['x(j,t)', 'Decision variable: 1 if job j runs in slot t, otherwise 0']].map(([k, v]) => (
                  <div key={k} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3">
                    <dt className="font-mono text-[#D9B4BE]">{k}</dt><dd className="text-[#E6D5D9]">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
          <div data-reveal className="self-start rounded-[6px] border border-ivory/15 bg-black/15 p-5 sm:p-6">
            <div className="mb-5 flex items-baseline justify-between gap-3">
              <p className="text-sm font-semibold">Same orders, same constraints</p>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#D9B4BE]">Illustrative</p>
            </div>
            <CompareSchedules />
            <p className="mt-5 border-t border-ivory/10 pt-4 text-sm text-[#E6D5D9]">
              Moving press, CNC and furnace runs out of peak hours lowers this example from <span className="num font-semibold text-ivory">{inr(BASE_COST)}</span> to{' '}
              <span className="num font-semibold text-ivory">{inr(OPT_COST)}</span>, with every deadline met and the same {TOTAL_UNITS.toLocaleString('en-IN')} units produced.
              The baseline is not hand-placed: it follows a stated rule, {BASELINE_RULE.charAt(0).toLowerCase() + BASELINE_RULE.slice(1)}
            </p>
          </div>
        </div>
        <div className="mt-16">
          <p data-reveal className="font-mono text-[10px] uppercase tracking-[0.14em] text-[#D9B4BE]">Subject to</p>
          <ul className="mt-4 grid gap-px overflow-hidden rounded-[6px] border border-ivory/15 bg-ivory/15 sm:grid-cols-2 lg:grid-cols-3">
            {CONSTRAINTS.map(([t, f]) => (
              <li key={t} data-reveal className="bg-primary-deep px-5 py-4">
                <p className="text-sm font-medium text-ivory">{t}</p>
                <p className="mt-1 font-mono text-xs text-[#D9B4BE]">{f}</p>
              </li>
            ))}
          </ul>
          <p data-reveal className="mt-6 flex items-start gap-2.5 text-sm text-[#E6D5D9]">
            <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#D9B4BE]" aria-hidden />
            Every run is labelled honestly: optimal when proven, feasible when the time limit ends the search first, and infeasible with an explanation of which constraints conflict.
          </p>
        </div>
      </div>
    </section>
  )
}

// ------------------------------------------------------------------ tabs helper
function useTabs(count: number) {
  const [i, setI] = useState(0)
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const keys: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }
    let next = i
    if (e.key in keys) next = (i + keys[e.key] + count) % count
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = count - 1
    else return
    e.preventDefault()
    setI(next)
    refs.current[next]?.focus()
  }
  return { i, setI, refs, onKey }
}

// ------------------------------------------------------------------ F. rescheduling
function Rescheduling() {
  const { i, setI, refs, onKey } = useTabs(RESCHEDULE_EVENTS.length)
  const ev = RESCHEDULE_EVENTS[i]
  return (
    <Section label="Dynamic rescheduling" className="bg-surface">
      <SectionHeading eyebrow="Dynamic rescheduling" title="Production changes. Your schedule adapts.">
        <p>Record what happened and GRIDPLAN re-plans the remaining work. Completed, running and locked work stays fixed, and every change is explained.</p>
      </SectionHeading>
      <div className="mt-12 grid gap-6 lg:grid-cols-[minmax(0,280px)_minmax(0,1fr)]">
        <div role="tablist" aria-label="Disruption" aria-orientation="vertical" className="flex gap-2 overflow-x-auto pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
          {RESCHEDULE_EVENTS.map((e, k) => (
            <button
              key={e.key}
              ref={(el) => { refs.current[k] = el }}
              role="tab"
              id={`rs-tab-${e.key}`}
              aria-selected={k === i}
              aria-controls="rs-panel"
              tabIndex={k === i ? 0 : -1}
              onClick={() => setI(k)}
              onKeyDown={onKey}
              className={`shrink-0 rounded-[4px] border px-4 py-3 text-left text-sm font-medium transition-colors lg:w-full ${
                k === i ? 'border-ink bg-[#171717] text-white' : 'border-line bg-ivory text-ink-2 hover:border-line-strong hover:text-ink'
              }`}
            >
              <span className="mr-2 font-mono text-xs opacity-70">{String(k + 1).padStart(2, '0')}</span>{e.label}
            </button>
          ))}
        </div>
        <div id="rs-panel" role="tabpanel" aria-labelledby={`rs-tab-${ev.key}`} className="min-w-0 rounded-[6px] border border-line bg-ivory p-5 sm:p-6">
          <div className="mb-5 flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-base font-semibold text-ink">{ev.detail}</p>
            <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-ink-2">Illustrative</p>
          </div>
          <RescheduleCompare event={ev} />
          <ul className="mt-5 grid gap-2 border-t border-line pt-4 text-sm text-ink sm:grid-cols-3">
            {ev.changes.map((c) => (
              <li key={c} className="flex gap-2"><ArrowRight className="mt-0.5 size-3.5 shrink-0 text-primary-2" aria-hidden />{c}</li>
            ))}
          </ul>
        </div>
      </div>
    </Section>
  )
}

// ------------------------------------------------------------------ G. scenarios
const fmtMetric = (m: ScenarioMetric, v: number) => (m.unit === 'inr' ? inr(v) : m.unit === 'h' ? `${v.toFixed(1)} h` : `${v.toFixed(1)} %`)
const CURRENT = '#1F6FA8'
const SCENARIO = '#87364B'

function MetricBars({ m }: { m: ScenarioMetric }) {
  const max = Math.max(m.current, m.scenario) * 1.08 || 1
  const delta = m.scenario - m.current
  const pctDelta = m.current ? (delta / m.current) * 100 : 0
  const good = delta === 0 ? null : (delta < 0) === (m.better === 'lower')
  return (
    <div className="py-4">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm font-medium text-ink">{m.label}</p>
        <p className={`num text-sm font-semibold ${good === null ? 'text-ink-2' : good ? 'text-success' : 'text-error'}`}>
          {Math.abs(pctDelta) < 0.05 ? 'No change' : `${pctDelta > 0 ? '+' : '−'}${Math.abs(pctDelta).toFixed(1)} %`}
        </p>
      </div>
      {[['Current plan', m.current, CURRENT], ['Scenario', m.scenario, SCENARIO]].map(([label, v, c]) => (
        <div key={label as string} className="mt-1.5 grid grid-cols-[5.5rem_minmax(0,1fr)_5.5rem] items-center gap-3 text-xs">
          <span className="text-ink-2">{label as string}</span>
          <span className="h-2.5 rounded-r-[2px] bg-cream">
            <span data-bar className="block h-full rounded-r-[2px]" style={{ width: `${((v as number) / max) * 100}%`, background: c as string }} />
          </span>
          <span className="num text-right text-ink">{fmtMetric(m, v as number)}</span>
        </div>
      ))}
    </div>
  )
}

function Scenarios() {
  const { i, setI, refs, onKey } = useTabs(SCENARIOS.length)
  const s = SCENARIOS[i]
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!panel.current || reducedMotion()) return
    gsap.fromTo(panel.current.querySelectorAll('[data-bar]'), { scaleX: 0, transformOrigin: 'left center' }, { scaleX: 1, duration: 0.6, ease: 'power3.out', stagger: 0.03 })
  }, [i])
  return (
    <Section id="scenarios" label="Scenario comparison">
      <SectionHeading eyebrow="Scenario comparison" title="Evaluate the impact before making a decision.">
        <p>The scenario simulator solves the current plan and a modified copy side by side. Nothing in production data changes until you decide.</p>
      </SectionHeading>
      <div className="mt-12">
        <div role="tablist" aria-label="Scenario" className="flex gap-2 overflow-x-auto pb-1">
          {SCENARIOS.map((sc, k) => (
            <button
              key={sc.key}
              ref={(el) => { refs.current[k] = el }}
              role="tab"
              id={`sc-tab-${sc.key}`}
              aria-selected={k === i}
              aria-controls="sc-panel"
              tabIndex={k === i ? 0 : -1}
              onClick={() => setI(k)}
              onKeyDown={onKey}
              className={`min-h-11 shrink-0 rounded-[4px] border px-4 py-2.5 text-sm font-medium transition-colors md:min-h-0 ${
                k === i ? 'border-ink bg-[#171717] text-white' : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink'
              }`}
            >
              {sc.name}
            </button>
          ))}
        </div>
        <div ref={panel} id="sc-panel" role="tabpanel" aria-labelledby={`sc-tab-${s.key}`} className="mt-4 grid gap-6 rounded-[6px] border border-line bg-surface p-5 sm:p-7 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-10">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-[3px] border border-[#1F6FA8]/30 bg-[#1F6FA8]/[0.06] px-2 py-0.5 font-mono text-[10px] uppercase tracking-[0.12em] text-[#1F6FA8]">
              <Sigma className="size-3" aria-hidden />Simulated
            </span>
            <h3 className="mt-4 text-2xl font-semibold tracking-tight text-ink">{s.name}</h3>
            <p className="mt-2 text-ink-2">{s.change}</p>
            <p className="mt-6 border-l-2 border-primary pl-4 leading-relaxed text-ink">{s.insight}</p>
            <p className="mt-6 text-xs leading-relaxed text-ink-2">
              Simulated with GRIDPLAN's scenario simulator on its bundled fictional demo plant (5 machines, 13 orders, 3-day horizon). These are not customer results.
            </p>
          </div>
          <div className="divide-y divide-line">
            {s.metrics.map((m) => <MetricBars key={m.label} m={m} />)}
            <ul className="flex gap-5 pt-4 text-xs text-ink-2">
              <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px]" style={{ background: CURRENT }} />Current plan</li>
              <li className="flex items-center gap-1.5"><span aria-hidden className="h-2.5 w-4 rounded-[2px]" style={{ background: SCENARIO }} />Scenario</li>
            </ul>
          </div>
        </div>
      </div>
    </Section>
  )
}

// ------------------------------------------------------------------ H. industries
const INDUSTRIES = [
  { t: 'Steel and metal processing', d: 'Reheating furnaces, rolling and annealing lines with long, power-hungry runs that benefit most from night-time tariffs.', load: 'Furnaces · rolling mills', Art: SteelArt },
  { t: 'Automotive components', d: 'Presses, moulding and machining cells working to tight customer call-offs and just-in-time deadlines.', load: 'Presses · machining', Art: AutomotiveArt },
  { t: 'Industrial machinery', d: 'Mixed job-shop production with many machine types, dependencies between operations and variable batch sizes.', load: 'CNC · assembly', Art: MachineryArt },
  { t: 'Fabrication facilities', d: 'Cutting, welding and forming lines where maintenance windows and machine compatibility drive the plan.', load: 'Laser · welding · forming', Art: FabricationArt },
  { t: 'Energy-intensive production', d: 'Any site with a contracted power limit and time-of-day pricing, where load must be shaped without losing output.', load: 'Load-limited sites', Art: EnergyArt },
]

function Industries() {
  return (
    <Section label="Industry applications" className="bg-surface">
      <SectionHeading eyebrow="Solutions" title="Built for plants where energy is a production input.">
        <p>GRIDPLAN fits manufacturing environments with flexible start times, significant electrical load and time-of-day pricing.</p>
      </SectionHeading>
      {/* Swiper carousel: drag, swipe, arrow keys or the dots; autoplay pauses on hover and for reduced motion. */}
      <div data-reveal className="industries-swiper mt-12">
        <Swiper
          modules={[A11y, Autoplay, Keyboard, Pagination]}
          spaceBetween={16}
          slidesPerView={1.1}
          breakpoints={{ 640: { slidesPerView: 2.1 }, 1024: { slidesPerView: 3 } }}
          grabCursor
          keyboard={{ enabled: true }}
          pagination={{ clickable: true }}
          autoplay={reducedMotion() ? false : { delay: 4200, disableOnInteraction: false, pauseOnMouseEnter: true }}
          a11y={{ enabled: true }}
          className="!pb-10"
        >
          {INDUSTRIES.map(({ t, d, load, Art }) => (
            <SwiperSlide key={t} className="!h-auto">
              <article className="flex h-full flex-col overflow-hidden rounded-[6px] border border-line bg-ivory transition-shadow duration-300 hover:shadow-[0_18px_40px_-24px_rgba(69,19,35,0.45)]">
                <div className="border-b border-line bg-cream/60 px-6 py-5"><Art /></div>
                <div className="flex flex-1 flex-col p-6">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-primary-2">{load}</p>
                  <h3 className="mt-2 text-lg font-semibold text-ink">{t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-2">{d}</p>
                </div>
              </article>
            </SwiperSlide>
          ))}
        </Swiper>
      </div>
    </Section>
  )
}

// ------------------------------------------------------------------ resources
function Resources() {
  const items: { icon: LucideIcon; t: string; d: string; to: string; cta: string }[] = [
    { icon: LayoutGrid, t: 'Planning workspace', d: 'Orders, machines, tariffs, the Gantt schedule, optimization, rescheduling and reports.', to: '/overview', cta: 'Open workspace' },
    { icon: BookOpen, t: 'API documentation', d: 'Interactive OpenAPI reference for every endpoint of the GRIDPLAN backend.', to: API_DOCS_URL, cta: 'Read the docs' },
    { icon: Sigma, t: 'The optimization model', d: 'Objective, decision variables and the constraints every schedule must satisfy.', to: '/optimization', cta: 'See the model' },
    { icon: ShieldCheck, t: 'Privacy and terms', d: 'How data, the sign-in cookie and optional analytics are handled.', to: '/privacy', cta: 'Privacy policy' },
  ]
  return (
    <Section label="Resources">
      <SectionHeading eyebrow="Resources" title="Everything you need to evaluate GRIDPLAN." />
      <ul className="mt-12 grid gap-px overflow-hidden rounded-[6px] border border-line bg-line sm:grid-cols-2 lg:grid-cols-4">
        {items.map(({ icon: Icon, t, d, to, cta }) => {
          const external = to.startsWith('http')
          const inner = (
            <>
              <Icon className="size-5 text-primary-2" aria-hidden />
              <h3 className="mt-5 text-base font-semibold text-ink">{t}</h3>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-ink-2">{d}</p>
              <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                {cta}<ArrowRight className="size-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden />
                {external && <span className="sr-only"> (opens in a new tab)</span>}
              </span>
            </>
          )
          const cls = 'group flex h-full flex-col bg-surface p-6 transition-colors hover:bg-ivory'
          return (
            <li key={t} data-reveal>
              {external ? <a href={to} target="_blank" rel="noopener noreferrer" className={cls}>{inner}</a> : <Link to={to} className={cls}>{inner}</Link>}
            </li>
          )
        })}
      </ul>
    </Section>
  )
}

// ------------------------------------------------------------------ I. final CTA
// ------------------------------------------------------------------ faq
const FAQS: { q: string; a: string }[] = [
  {
    q: 'What does GRIDPLAN actually optimize?',
    a: 'It decides when and on which machine each production order runs, so that energy-heavy work lands in cheaper tariff hours. Every schedule still meets order deadlines, machine capacity, maintenance windows and your plant’s power limit; cost is reduced only within those rules.',
  },
  {
    q: 'What data do I need to get started?',
    a: 'Three things: your machines (with their power draw), a time-of-day electricity tariff, and the production orders you want planned (duration, due date and eligible machines). A new workspace starts empty and a short checklist walks you through adding each.',
  },
  {
    q: 'How does the optimizer work?',
    a: 'GRIDPLAN builds a constraint model of your orders and solves it with Google OR-Tools CP-SAT. The planning horizon is split into time slots (30 minutes by default), and the solver searches for the lowest-cost feasible schedule within a time limit you can set.',
  },
  {
    q: 'What happens when something changes on the floor?',
    a: 'Use rescheduling. Record what happened (a machine breakdown, an urgent order, a changed deadline or a new tariff) and GRIDPLAN re-plans the remaining work, keeping finished and running jobs where they are. If you want to see the effect before changing anything, run the same change as a what-if scenario first.',
  },
  {
    q: 'Is my plant data kept private?',
    a: 'Yes. Each account has its own isolated workspace: machines, orders, tariffs and schedules are scoped to your account and are never visible to other users. Analytics only run if you accept them in the cookie banner.',
  },
]

function Faq() {
  const [open, setOpen] = useState<number | null>(0)
  return (
    <Section id="faq" label="Frequently asked questions" className="bg-grid">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:gap-16">
        <div data-reveal>
          <SectionHeading eyebrow="FAQ" title="Questions plant teams ask first.">
            <p>How GRIDPLAN plans production around electricity prices, and what it needs from you.</p>
          </SectionHeading>
          <div className="mt-8 hidden lg:block">
            <CtaLink to="/how-it-works" variant="outline">See how it works</CtaLink>
          </div>
        </div>
        <ul data-reveal className="divide-y divide-line rounded-[6px] border border-line bg-surface">
          {FAQS.map(({ q, a }, i) => {
            const isOpen = open === i
            return (
              <li key={q}>
                <h3>
                  <button
                    type="button"
                    id={`faq-q-${i}`}
                    aria-expanded={isOpen}
                    aria-controls={`faq-a-${i}`}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-semibold text-ink transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary sm:px-6 sm:py-5 sm:text-base"
                  >
                    {q}
                    <motion.span aria-hidden animate={{ rotate: isOpen ? 45 : 0 }} transition={{ duration: 0.25 }}
                      className={`flex size-8 shrink-0 items-center justify-center rounded-full border ${isOpen ? 'border-primary bg-primary text-ivory' : 'border-line-strong text-ink-2'}`}>
                      <Plus className="size-4" />
                    </motion.span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <motion.div
                      id={`faq-a-${i}`}
                      role="region"
                      aria-labelledby={`faq-q-${i}`}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="px-5 pb-5 pr-14 text-sm leading-relaxed text-ink-2 sm:px-6 sm:pr-16">{a}</p>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            )
          })}
        </ul>
      </div>
    </Section>
  )
}

function FinalCta() {
  const { status } = useAuth()
  const signedIn = status === 'authenticated'
  return (
    <section id="get-started" aria-labelledby="cta-title" className="bg-grid scroll-mt-20 border-b border-line">
      <div className="mx-auto max-w-[1200px] px-5 py-16 text-center sm:px-8 sm:py-24 lg:py-32" data-reveal>
        <div className="flex justify-center"><Eyebrow>Get started</Eyebrow></div>
        <h2 id="cta-title" className="mx-auto mt-5 max-w-3xl text-[clamp(2rem,7vw,2.5rem)] font-semibold leading-[1.05] tracking-[-0.03em] text-ink sm:text-[3.4rem]">
          Make every production hour count.
        </h2>
        <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-ink-2">
          Bring production planning, energy costs, and operational constraints into one optimized scheduling workflow.
        </p>
        <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row">
          <CtaLink to={signedIn ? '/overview' : '/register'}>Explore GRIDPLAN</CtaLink>
          {SUPPORT_EMAIL
            ? <CtaLink to={DEMO_HREF} variant="outline" icon={null}>Request a Demo</CtaLink>
            : !signedIn && <CtaLink to="/login" variant="outline" icon={null}>Sign in</CtaLink>}
        </div>
      </div>
    </section>
  )
}
