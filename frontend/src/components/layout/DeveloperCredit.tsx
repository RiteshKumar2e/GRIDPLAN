import { Mail } from 'lucide-react'
import type { ComponentType, SVGProps } from 'react'

type BrandMarkProps = SVGProps<SVGSVGElement>

function LinkedInMark(props: BrandMarkProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M20.45 20.45h-3.56v-5.57c0-1.33-.02-3.04-1.85-3.04-1.85 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.47-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45ZM22.22 0H1.77C.79 0 0 .77 0 1.73v20.54C0 23.23.79 24 1.77 24h20.45c.98 0 1.78-.77 1.78-1.73V1.73C24 .77 23.2 0 22.22 0Z" />
    </svg>
  )
}

function GitHubMark(props: BrandMarkProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.82-.26.82-.58v-2.04c-3.34.72-4.04-1.61-4.04-1.61-.55-1.39-1.33-1.76-1.33-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.84 2.81 1.31 3.49 1 .11-.78.42-1.31.76-1.61-2.66-.3-5.47-1.33-5.47-5.93 0-1.31.47-2.38 1.24-3.22-.12-.3-.54-1.52.12-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6.01 0c2.29-1.55 3.3-1.23 3.3-1.23.66 1.66.24 2.88.12 3.18.77.84 1.23 1.91 1.23 3.22 0 4.61-2.8 5.63-5.48 5.92.43.37.82 1.1.82 2.22v3.29c0 .32.22.69.83.58A12 12 0 0 0 12 .3Z" />
    </svg>
  )
}

const socialLinks: { label: string; href: string; Icon: ComponentType<BrandMarkProps> }[] = [
  { label: 'LinkedIn', href: 'https://www.linkedin.com/in/riteshkumar-tech/', Icon: LinkedInMark },
  { label: 'GitHub', href: 'https://github.com/RiteshKumar2e', Icon: GitHubMark },
  { label: 'Email', href: 'mailto:riteshkumar90359@gmail.com', Icon: Mail },
]

/** Compact attribution with direct social links; the credit itself is not interactive. */
export function DeveloperCredit({ tone = 'light', icons = true }: { tone?: 'light' | 'dark'; icons?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className={tone === 'dark' ? 'text-[#E6D5D9]' : 'text-ink-2'}>
        Built by <span className="font-medium">Ritesh Kumar</span>
      </span>
      {icons && <SocialIcons tone={tone} />}
    </div>
  )
}

/** Ritesh Kumar's LinkedIn, GitHub and email as icon buttons. */
export function SocialIcons({ tone = 'light', className = '' }: { tone?: 'light' | 'dark'; className?: string }) {
  const iconTone = tone === 'dark'
    ? 'text-[#E6D5D9] hover:bg-ivory/10 hover:text-ivory'
    : 'text-ink-2 hover:bg-cream hover:text-ink'
  return (
      <nav aria-label="Ritesh Kumar social links" className={`flex items-center gap-1 ${className}`}>
        {socialLinks.map(({ label, href, Icon }) => {
          const external = href.startsWith('https://')
          return (
            <a
              key={label}
              href={href}
              aria-label={label}
              title={label}
              {...(external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              className={`inline-flex size-11 items-center justify-center rounded-full transition-[color,background-color,transform] duration-200 hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 md:size-8 ${iconTone} ${tone === 'dark' ? 'focus-visible:ring-ivory focus-visible:ring-offset-primary-deep' : 'focus-visible:ring-primary focus-visible:ring-offset-ivory'}`}
            >
              <span aria-hidden="true">
                {label === 'Email'
                  ? <Mail className="size-4" />
                  : <Icon className="size-4" />}
              </span>
              {external && <span className="sr-only">(opens in a new tab)</span>}
            </a>
          )
        })}
      </nav>
  )
}
