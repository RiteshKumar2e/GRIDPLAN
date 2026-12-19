import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'

interface WrapProps {
  label: string
  error?: string
  hint?: ReactNode
  required?: boolean
  className?: string
  children: (id: string, describedBy: string | undefined) => ReactNode
}

function FieldWrap({ label, error, hint, required, className = '', children }: WrapProps) {
  const id = useId()
  const describedBy = error ? `${id}-err` : hint ? `${id}-hint` : undefined
  return (
    <div className={`flex min-w-0 flex-col gap-1.5 ${className}`}>
      <label htmlFor={id} className="text-xs font-medium text-ink">
        {label}
        {required && <span className="ml-0.5 text-primary-2" aria-hidden>*</span>}
      </label>
      {children(id, describedBy)}
      {error ? (
        <p id={`${id}-err`} className="text-xs text-error" role="alert">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-ink-2">{hint}</p>
      ) : null}
    </div>
  )
}

type Common = { label: string; error?: string; hint?: ReactNode; wrapClass?: string }

export const TextField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & Common>(function TextField(
  { label, error, hint, wrapClass, required, className = '', ...rest }, ref) {
  return (
    <FieldWrap label={label} error={error} hint={hint} required={required} className={wrapClass}>
      {(id, d) => (
        <input ref={ref} id={id} aria-invalid={!!error} aria-describedby={d} aria-required={required} className={`field-input ${className}`} {...rest} />
      )}
    </FieldWrap>
  )
})

export const SelectField = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement> & Common & { children: ReactNode }>(function SelectField(
  { label, error, hint, wrapClass, required, className = '', children, ...rest }, ref) {
  return (
    <FieldWrap label={label} error={error} hint={hint} required={required} className={wrapClass}>
      {(id, d) => (
        <select ref={ref} id={id} aria-invalid={!!error} aria-describedby={d} aria-required={required} className={`field-input pr-8 ${className}`} {...rest}>
          {children}
        </select>
      )}
    </FieldWrap>
  )
})

export const TextAreaField = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement> & Common>(function TextAreaField(
  { label, error, hint, wrapClass, required, className = '', ...rest }, ref) {
  return (
    <FieldWrap label={label} error={error} hint={hint} required={required} className={wrapClass}>
      {(id, d) => (
        <textarea ref={ref} id={id} aria-invalid={!!error} aria-describedby={d} rows={3} className={`field-input resize-y ${className}`} {...rest} />
      )}
    </FieldWrap>
  )
})

export function Checkbox({ label, hint, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId()
  return (
    <div className="flex items-start gap-2.5">
      <input id={id} type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[#641C32]" {...rest} />
      <label htmlFor={id} className="text-sm text-ink">
        {label}
        {hint && <span className="block text-xs text-ink-2">{hint}</span>}
      </label>
    </div>
  )
}

/** Shows a server-side error summary inside forms. */
export function FormError({ message, lines }: { message?: string | null; lines?: string[] }) {
  if (!message) return null
  return (
    <div role="alert" className="rounded-sm border border-error/25 bg-error-tint px-3 py-2 text-sm text-error">
      <p className="font-medium">{message}</p>
      {lines && lines.length > 0 && (
        <ul className="mt-1 list-disc pl-4 text-xs text-ink-2">{lines.map((l, i) => <li key={i}>{l}</li>)}</ul>
      )}
    </div>
  )
}
