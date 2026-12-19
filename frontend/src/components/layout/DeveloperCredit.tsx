import { ArrowUpRight, BriefcaseBusiness, CodeXml, Globe, Mail } from 'lucide-react'
import { useState } from 'react'
import { Overlay } from '../common/Overlay'

const DEV = {
  name: 'Ritesh Kumar',
  role: 'Software Developer | Full-Stack Developer',
  portfolio: 'https://riteshkr.info/',
  links: [
    { label: 'LinkedIn', value: 'riteshkumar-tech', href: 'https://www.linkedin.com/in/riteshkumar-tech/', icon: BriefcaseBusiness },
    { label: 'GitHub', value: 'RiteshKumar2e', href: 'https://github.com/RiteshKumar2e', icon: CodeXml },
    { label: 'Email', value: 'riteshkumar90359@gmail.com', href: 'mailto:riteshkumar90359@gmail.com', icon: Mail },
  ],
}

/** Small footer credit that opens a developer profile dialog on click (never automatically). */
export function DeveloperCredit({ tone = 'light' }: { tone?: 'light' | 'dark' }) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`rounded-[2px] underline-offset-4 transition-colors hover:underline ${tone === 'dark' ? 'text-[#E6D5D9] hover:text-ivory' : 'text-ink-2 hover:text-ink'}`}
      >
        Built by <span className="font-medium">{DEV.name}</span>
      </button>
      <Overlay open={open} onClose={() => setOpen(false)} size="sm" title={`Built by ${DEV.name}`} description={DEV.role}>
        <div className="space-y-5">
          <p className="text-sm leading-relaxed text-ink-2">
            GRIDPLAN was designed and developed end to end by {DEV.name}: the CP-SAT scheduling engine, the FastAPI backend on Turso and
            this React interface.
          </p>
          <a
            href={DEV.portfolio}
            target="_blank"
            rel="noopener noreferrer"
            data-autofocus
            className="group flex items-center justify-between gap-3 rounded-[4px] bg-primary px-4 py-3.5 text-ivory transition-colors hover:bg-primary-deep"
          >
            <span className="flex items-center gap-3">
              <Globe className="size-5 shrink-0" aria-hidden />
              <span>
                <span className="block text-sm font-semibold">View portfolio</span>
                <span className="block text-xs text-[#E6D5D9]">riteshkr.info</span>
              </span>
            </span>
            <ArrowUpRight className="size-4 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <ul className="divide-y divide-line rounded-[4px] border border-line">
            {DEV.links.map(({ label, value, href, icon: Icon }) => {
              const external = href.startsWith('http')
              return (
                <li key={label}>
                  <a
                    href={href}
                    {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
                    className="flex items-center gap-3 px-4 py-3 text-sm transition-colors hover:bg-ivory"
                  >
                    <Icon className="size-4 shrink-0 text-primary-2" aria-hidden />
                    <span className="w-16 shrink-0 text-ink-2">{label}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-ink">{value}</span>
                    {external && <ArrowUpRight className="size-3.5 shrink-0 text-ink-3" aria-hidden />}
                    {external && <span className="sr-only">(opens in a new tab)</span>}
                  </a>
                </li>
              )
            })}
          </ul>
        </div>
      </Overlay>
    </>
  )
}
