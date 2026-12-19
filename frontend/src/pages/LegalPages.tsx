import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { SUPPORT_EMAIL } from '../components/layout/Footer'
import { PageHeader } from '../components/layout/PageHeader'
import { usePageMeta } from '../hooks/useUi'
import { useConsent } from '../store/consent'

const UPDATED = '19 December 2026'

function Contact() {
  return SUPPORT_EMAIL
    ? <>write to <a className="font-medium text-primary underline underline-offset-2" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a></>
    : <>contact the administrator of this GRIDPLAN installation</>
}

function Doc({ children }: { children: ReactNode }) {
  return (
    <article className="max-w-3xl space-y-6 text-sm leading-relaxed text-ink-2 [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:text-ink [&_li]:ml-5 [&_li]:list-disc [&_strong]:text-ink [&_ul]:space-y-1">
      {children}
    </article>
  )
}

export function PrivacyPage() {
  usePageMeta('Privacy policy', 'How GRIDPLAN handles production data, browser storage and optional analytics.')
  const { reset } = useConsent()
  return (
    <div>
      <PageHeader eyebrow="Legal" title="Privacy policy" description={`Last updated ${UPDATED}`} />
      <Doc>
        <section>
          <h2>What GRIDPLAN stores</h2>
          <p>
            GRIDPLAN stores the planning data you enter: orders, machines, maintenance windows, tariff profiles, schedules, optimization runs,
            simulations and an activity log. This data is kept in the Turso database configured by the operator of this installation. Avoid
            putting personal information in free-text fields such as notes.
          </p>
        </section>
        <section>
          <h2>Your account</h2>
          <ul>
            <li>To create an account we ask for your <strong>full name, work email, company name and role</strong>, and nothing else.</li>
            <li>Passwords are never stored. The server keeps only a salted <strong>scrypt</strong> hash.</li>
            <li>Password reset links are single-use, expire after 30 minutes and are stored only as a hash.</li>
            <li>We record the time of your last sign-in to show account activity.</li>
          </ul>
        </section>
        <section>
          <h2>Cookies and browser storage</h2>
          <ul>
            <li><strong>One strictly necessary cookie</strong> (<code>gridplan_session</code>) is set when you sign in. It is HttpOnly, cannot be read by scripts, and only identifies your session. It lasts until you close the browser, or 30 days if you choose “Remember me”. Signing out deletes it.</li>
            <li><strong>Strictly necessary local storage</strong> keeps interface preferences, such as the collapsed sidebar and your privacy choice. It never leaves your browser.</li>
            <li><strong>Optional analytics</strong> load only if the operator has configured them and you choose “Allow analytics”. They are cookie-less and record page views without personal identifiers.</li>
          </ul>
          <p className="mt-3">
            You can change your choice at any time:{' '}
            <button onClick={reset} className="font-medium text-primary underline underline-offset-2">open privacy preferences</button>.
          </p>
        </section>
        <section>
          <h2>Server logs</h2>
          <p>
            The API writes technical logs (time, path, status code, duration and a request id) to diagnose errors and to limit request rates. Logs do
            not contain request bodies.
          </p>
        </section>
        <section>
          <h2>Security</h2>
          <p>
            Database credentials exist only on the server. In production the application is served over HTTPS and sends strict security headers.
          </p>
        </section>
        <section>
          <h2>Contact</h2>
          <p>For questions about this policy or to request deletion of data, <Contact />.</p>
        </section>
        <p><Link to="/terms" className="font-medium text-primary underline underline-offset-2">Read the terms of use</Link></p>
      </Doc>
    </div>
  )
}

export function TermsPage() {
  usePageMeta('Terms of use', 'Terms for using GRIDPLAN production scheduling software.')
  return (
    <div>
      <PageHeader eyebrow="Legal" title="Terms of use" description={`Last updated ${UPDATED}`} />
      <Doc>
        <section>
          <h2>Purpose</h2>
          <p>
            Accounts are personal: keep your password confidential and sign out on shared computers. GRIDPLAN is decision-support software. It proposes production schedules that reduce electricity cost under the constraints you enter.
            Planners remain responsible for checking a schedule before releasing it to the shop floor.
          </p>
        </section>
        <section>
          <h2>Results and limits</h2>
          <ul>
            <li>Results are only as accurate as the orders, machine data and tariffs entered.</li>
            <li>A schedule marked <strong>feasible</strong> satisfies every modelled constraint but is not proven to be the cheapest. Only <strong>optimal</strong> results are proven.</li>
            <li>Scenario results are simulations. They do not change production data and are not commitments.</li>
            <li>Cost figures are estimates of energy cost from the tariff profile and do not include demand charges, taxes or other fees unless modelled.</li>
          </ul>
        </section>
        <section>
          <h2>Demo data</h2>
          <p>Installations loaded with the seed command contain fictional machines, orders and tariffs, marked as demo data throughout the interface.</p>
        </section>
        <section>
          <h2>Acceptable use</h2>
          <p>Do not attempt to overload, probe or bypass the API rate limits and security controls. Automated heavy requests may be refused.</p>
        </section>
        <section>
          <h2>No warranty</h2>
          <p>The software is provided “as is”, without warranty of any kind, to the extent permitted by law.</p>
        </section>
        <section>
          <h2>Contact</h2>
          <p>To ask about these terms, <Contact />.</p>
        </section>
        <p><Link to="/privacy" className="font-medium text-primary underline underline-offset-2">Read the privacy policy</Link></p>
      </Doc>
    </div>
  )
}
