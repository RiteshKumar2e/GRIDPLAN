import { DemoButton } from '../components/landing/primitives'
import { zodResolver } from '@hookform/resolvers/zod'
import { ArrowLeft, ArrowRight, CheckCircle2, MailCheck, TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { z } from 'zod'
import { AuthAlert, AuthField, AuthLayout, EMAIL_RE, PasswordField, StrengthMeter, SubmitButton, passwordProblem } from '../components/auth/AuthKit'
import { usePageMeta } from '../hooks/useUi'
import { api } from '../services/api'
import { ApiError, errorMessage } from '../services/http'
import { safeNext, useAuth } from '../store/auth'
import { useToast } from '../store/toast'
import type { AccountRole } from '../types/api'

const email = z.string().trim().min(1, 'Enter your email address').max(254).regex(EMAIL_RE, 'Enter a valid email address')
const strongPassword = z.string().superRefine((v, ctx) => {
  const p = passwordProblem(v)
  if (p) ctx.addIssue({ code: 'custom', message: p })
})

function authError(e: unknown, fallback: string): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return e.message
    if (e.status === 0) return e.message
    return e.message || fallback
  }
  return errorMessage(e) || fallback
}

const LinkCls = 'font-medium text-primary underline-offset-4 hover:underline'

// ================================================================== login
const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Enter your password').max(128),
  remember: z.boolean(),
})
type LoginValues = z.infer<typeof loginSchema>

export function LoginPage() {
  usePageMeta('Sign in', 'Sign in to the GRIDPLAN production scheduling workspace.')
  const { login, status, user } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const location = useLocation()
  const next = safeNext(params.get('next'))
  // The administrator lands in the admin console unless a specific page was requested.
  const destination = (u: { is_admin?: boolean } | null) => (!params.get('next') && u?.is_admin ? '/admin' : next)
  const [error, setError] = useState<string | null>(null)
  const notice = (location.state as { notice?: string } | null)?.notice
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '', remember: true },
  })

  if (status === 'authenticated') return <Navigate to={destination(user)} replace />

  const onSubmit = handleSubmit(async (v) => {
    setError(null)
    try {
      const signedIn = await login(v.email.trim(), v.password, v.remember)
      navigate(destination(signedIn), { replace: true })
    } catch (e) {
      setError(authError(e, 'Could not sign you in. Try again.'))
    }
  })

  return (
    <AuthLayout
      title="Sign in to GRIDPLAN"
      subtitle="Plan production around energy prices, deadlines and machine limits."
      footer={<>New to GRIDPLAN? <Link to={`/register${params.get('next') ? `?next=${encodeURIComponent(next)}` : ''}`} className={LinkCls}>Create an account</Link></>}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {notice && <AuthAlert tone="success">{notice}</AuthAlert>}
        {params.get('next') && !notice && !error && <AuthAlert tone="info">Sign in to continue to the workspace.</AuthAlert>}
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        <AuthField label="Email address" type="email" autoComplete="email" inputMode="email" autoFocus {...register('email')} error={errors.email?.message} />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          {...register('password')}
          error={errors.password?.message}
          aside={<Link to="/forgot-password" className="text-sm text-primary underline-offset-4 hover:underline">Forgot password?</Link>}
        />
        <label className="flex cursor-pointer items-center gap-2.5 text-sm text-ink">
          <input type="checkbox" className="size-4 accent-primary" {...register('remember')} />
          Remember me for 30 days
        </label>
        <SubmitButton loading={isSubmitting} loadingText="Signing in…">Sign in</SubmitButton>
      </form>
      <div className="mt-6 border-t border-line pt-5 text-center">
        <p className="mb-3 text-sm text-ink-2">Just evaluating? Open a sample plant without signing up.</p>
        <DemoButton variant="outline" className="w-full" />
      </div>
    </AuthLayout>
  )
}

// ================================================================== register
const ROLES: { value: AccountRole; label: string }[] = [
  { value: 'production_manager', label: 'Production Manager' },
  { value: 'operations_manager', label: 'Operations Manager' },
  { value: 'planner', label: 'Planner' },
  { value: 'other', label: 'Other' },
]

const registerSchema = z
  .object({
    full_name: z.string().trim().min(2, 'Enter your full name').max(120),
    email,
    company: z.string().trim().min(2, 'Enter your company name').max(160),
    role: z.enum(['production_manager', 'operations_manager', 'planner', 'other'], { message: 'Choose your role' }),
    password: strongPassword,
    confirm: z.string().min(1, 'Confirm your password'),
    accept_terms: z.boolean().refine((v) => v, 'Accept the Terms of Service and Privacy Policy to continue'),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })
  .refine((v) => v.password.toLowerCase() !== v.email.trim().toLowerCase(), { path: ['password'], message: 'Do not use your email address as the password' })
type RegisterValues = z.input<typeof registerSchema>

const REGISTER_STEPS = [
  { label: 'Organization', fields: ['company', 'role'] as const },
  { label: 'Your details', fields: ['full_name', 'email'] as const },
  { label: 'Account security', fields: ['password', 'confirm', 'accept_terms'] as const },
] as const

export function RegisterPage() {
  usePageMeta('Create account', 'Create a GRIDPLAN account to plan production schedules around electricity tariffs.')
  const { register: signUp, status } = useAuth()
  const toast = useToast()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const next = safeNext(params.get('next'))
  const [error, setError] = useState<string | null>(null)
  const [step, setStep] = useState(0)
  const { register, handleSubmit, watch, trigger, setError: setFieldError, formState: { errors, isSubmitting } } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    mode: 'onTouched',
    defaultValues: { full_name: '', email: '', company: '', role: undefined, password: '', confirm: '', accept_terms: false },
  })
  const pw = watch('password') ?? ''
  const advance = async () => {
    const fields = REGISTER_STEPS[step].fields
    if (await trigger([...fields], { shouldFocus: true })) {
      setStep((current) => Math.min(current + 1, REGISTER_STEPS.length - 1))
      setError(null)
      window.scrollTo({ top: 0, behavior: 'smooth' })
    }
  }
  const goBack = () => {
    setStep((current) => Math.max(current - 1, 0))
    setError(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  if (status === 'authenticated') return <Navigate to={next} replace />

  const onSubmit = handleSubmit(async (v) => {
    setError(null)
    try {
      const u = await signUp({
        full_name: v.full_name.trim(), email: v.email.trim(), company: v.company.trim(),
        role: v.role as AccountRole, password: v.password, accept_terms: true,
      })
      toast.success('Account created', `Welcome to GRIDPLAN, ${u.full_name.split(' ')[0]}.`)
      navigate(next, { replace: true })
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        setFieldError('email', { message: 'An account with this email already exists. Sign in instead.' })
        setStep(1)
        return
      }
      if (e instanceof ApiError) {
        const fe = e.fieldErrors
        Object.entries(fe).forEach(([k, m]) => setFieldError(k as keyof RegisterValues, { message: m }))
        if (Object.keys(fe).length) {
          const invalidField = Object.keys(fe)[0]
          setStep(invalidField === 'company' || invalidField === 'role' ? 0
            : invalidField === 'full_name' || invalidField === 'email' ? 1 : 2)
          return
        }
      }
      setError(authError(e, 'Could not create the account. Try again.'))
    }
  })

  return (
    <AuthLayout
      title="Create your GRIDPLAN account."
      subtitle="Start managing production schedules and making more informed energy-cost decisions."
      footer={<>Already have an account? <Link to="/login" className={LinkCls}>Sign in</Link></>}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        <div aria-label="Registration progress">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-ink">Step {step + 1} of {REGISTER_STEPS.length} — {REGISTER_STEPS[step].label}</p>
            <p className="font-mono text-xs text-ink-2">{String(step + 1).padStart(2, '0')} / 03</p>
          </div>
          <div className="grid grid-cols-3 gap-1.5" aria-hidden="true">
            {REGISTER_STEPS.map((item, index) => (
              <span key={item.label} className={`h-1 rounded-full transition-colors ${index <= step ? 'bg-primary' : 'bg-line-strong'}`} />
            ))}
          </div>
        </div>
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        {step === 0 && (
          <div className="space-y-5">
            <AuthField label="Company name" autoComplete="organization" autoFocus {...register('company')} error={errors.company?.message} />
            <div>
              <label htmlFor="role" className="mb-1.5 block text-sm font-medium text-ink">Your role</label>
              <select
                id="role"
                {...register('role')}
                aria-invalid={!!errors.role}
                defaultValue=""
                className={`h-11 w-full rounded-[4px] border bg-surface px-3 text-[15px] text-ink outline-none focus:border-primary-2 focus:ring-2 focus:ring-primary-2/15 ${errors.role ? 'border-error' : 'border-line-strong'}`}
              >
                <option value="" disabled>Choose your role…</option>
                {ROLES.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
              </select>
              {errors.role && <p role="alert" className="mt-1.5 text-xs text-error">{errors.role.message}</p>}
            </div>
          </div>
        )}
        {step === 1 && (
          <div className="space-y-5">
            <AuthField label="Full name" autoComplete="name" autoFocus {...register('full_name')} error={errors.full_name?.message} />
            <AuthField label="Work email" type="email" autoComplete="email" inputMode="email" {...register('email')} error={errors.email?.message} />
          </div>
        )}
        {step === 2 && (
          <div className="space-y-5">
            <div>
              <PasswordField label="Password" autoComplete="new-password" autoFocus {...register('password')} error={errors.password?.message} />
              <StrengthMeter password={pw} />
            </div>
            <PasswordField label="Confirm password" autoComplete="new-password" {...register('confirm')} error={errors.confirm?.message} />
            <div>
              <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink">
                <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-primary" aria-invalid={!!errors.accept_terms} {...register('accept_terms')} />
                <span>
                  I agree to the <Link to="/terms" target="_blank" rel="noopener" className={LinkCls}>Terms of Service</Link> and{' '}
                  <Link to="/privacy" target="_blank" rel="noopener" className={LinkCls}>Privacy Policy</Link>.
                </span>
              </label>
              {errors.accept_terms && <p role="alert" className="mt-1.5 text-xs text-error">{errors.accept_terms.message}</p>}
            </div>
          </div>
        )}
        <div className="flex gap-3">
          {step > 0 && (
            <button type="button" onClick={goBack} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-[4px] border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-cream">
              <ArrowLeft className="size-4" aria-hidden />Back
            </button>
          )}
          {step < REGISTER_STEPS.length - 1 ? (
            <button type="button" onClick={() => void advance()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-[4px] bg-primary px-4 text-sm font-medium text-ivory transition-colors hover:bg-primary-deep">
              Continue<ArrowRight className="size-4" aria-hidden />
            </button>
          ) : (
            <div className="flex-1"><SubmitButton loading={isSubmitting} loadingText="Creating account…">Create account</SubmitButton></div>
          )}
        </div>
      </form>
    </AuthLayout>
  )
}

// ================================================================== forgot password
export function ForgotPasswordPage() {
  usePageMeta('Reset password', 'Request a link to reset your GRIDPLAN password.')
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<{ email: string }>({
    resolver: zodResolver(z.object({ email })),
    defaultValues: { email: '' },
  })
  const onSubmit = handleSubmit(async (v) => {
    setError(null)
    try {
      await api.auth.forgotPassword(v.email.trim())
      setSentTo(v.email.trim())
    } catch (e) {
      setError(authError(e, 'Could not send the reset link. Try again.'))
    }
  })

  if (sentTo) {
    return (
      <AuthLayout title="Check your email" footer={<Link to="/login" className={LinkCls}>Return to sign in</Link>}>
        <div className="flex gap-3 rounded-[4px] border border-line bg-surface p-4">
          <MailCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
          <p className="text-sm leading-relaxed text-ink">
            If an account exists for <strong className="font-semibold">{sentTo}</strong>, we have sent a link to reset the password. The link expires in 30 minutes and can be used once.
          </p>
        </div>
        <p className="mt-5 text-sm text-ink-2">
          No email after a few minutes? Check the spam folder, or <button type="button" onClick={() => setSentTo(null)} className={LinkCls}>try another address</button>.
        </p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Forgot your password?"
      subtitle="Enter the email address you signed up with and we will send you a link to choose a new password."
      footer={<Link to="/login" className={LinkCls}>Return to sign in</Link>}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        <AuthField label="Email address" type="email" autoComplete="email" inputMode="email" autoFocus {...register('email')} error={errors.email?.message} />
        <SubmitButton loading={isSubmitting} loadingText="Sending link…">Send reset link</SubmitButton>
      </form>
    </AuthLayout>
  )
}

// ================================================================== reset password
const resetSchema = z.object({ password: strongPassword, confirm: z.string().min(1, 'Confirm your new password') })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: 'Passwords do not match' })

export function ResetPasswordPage() {
  usePageMeta('Choose a new password', 'Set a new password for your GRIDPLAN account.')
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const token = params.get('token') ?? ''
  const [check, setCheck] = useState<{ state: 'checking' | 'valid' | 'invalid' | 'error'; hint?: string | null; message?: string }>({ state: token ? 'checking' : 'invalid' })
  const [error, setError] = useState<string | null>(null)
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm<{ password: string; confirm: string }>({
    resolver: zodResolver(resetSchema),
    mode: 'onTouched',
    defaultValues: { password: '', confirm: '' },
  })
  const pw = watch('password') ?? ''

  useEffect(() => {
    if (!token) return
    api.auth.checkResetToken(token)
      .then((r) => setCheck(r.valid ? { state: 'valid', hint: r.email_hint } : { state: 'invalid' }))
      .catch((e) => setCheck({ state: 'error', message: authError(e, 'Could not check the link.') }))
  }, [token])

  const onSubmit = handleSubmit(async (v) => {
    setError(null)
    try {
      await api.auth.resetPassword(token, v.password)
      navigate('/login', { replace: true, state: { notice: 'Your password has been changed. Sign in with the new password.' } })
    } catch (e) {
      if (e instanceof ApiError && (e.status === 400 || e.status === 410)) setCheck({ state: 'invalid' })
      else setError(authError(e, 'Could not change the password. Try again.'))
    }
  })

  if (check.state === 'checking') {
    return <AuthLayout title="Checking your link…"><div className="h-24 animate-pulse rounded-[4px] bg-cream" aria-hidden /></AuthLayout>
  }
  if (check.state === 'invalid' || check.state === 'error') {
    return (
      <AuthLayout title={check.state === 'error' ? 'Something went wrong' : 'This link has expired'} footer={<Link to="/login" className={LinkCls}>Return to sign in</Link>}>
        <div className="flex gap-3 rounded-[4px] border border-warning/30 bg-warning-tint p-4">
          <TriangleAlert className="mt-0.5 size-5 shrink-0 text-warning-ink" aria-hidden />
          <p className="text-sm leading-relaxed text-ink">
            {check.state === 'error' ? check.message : 'Password reset links expire after 30 minutes and work only once. Request a new link to continue.'}
          </p>
        </div>
        <Link to="/forgot-password" className="mt-6 inline-flex h-11 w-full items-center justify-center rounded-[4px] bg-primary text-[15px] font-medium text-ivory hover:bg-primary-deep">
          Request a new link
        </Link>
      </AuthLayout>
    )
  }
  return (
    <AuthLayout
      title="Choose a new password"
      subtitle={check.hint ? <>For the account <strong className="font-medium text-ink">{check.hint}</strong>. You will be signed out on every device.</> : 'You will be signed out on every device.'}
      footer={<Link to="/login" className={LinkCls}>Return to sign in</Link>}
    >
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {error && <AuthAlert tone="error">{error}</AuthAlert>}
        <div>
          <PasswordField label="New password" autoComplete="new-password" autoFocus {...register('password')} error={errors.password?.message} />
          <StrengthMeter password={pw} />
        </div>
        <PasswordField label="Confirm new password" autoComplete="new-password" {...register('confirm')} error={errors.confirm?.message} />
        <SubmitButton loading={isSubmitting} loadingText="Saving…">
          <CheckCircle2 className="size-4" aria-hidden />Save new password
        </SubmitButton>
      </form>
    </AuthLayout>
  )
}
