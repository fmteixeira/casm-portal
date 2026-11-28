// Small mobile-first building blocks for the admin page: big tap targets, full-screen sheets.

import { useEffect, type ReactNode } from 'react'
import { Close } from '../components/icons'

export const input =
  'h-12 w-full border border-line2 bg-card px-3 text-base text-text outline-none focus:border-accent disabled:opacity-50'

export const btn = {
  base: 'flex h-12 cursor-pointer items-center justify-center gap-2 px-4 font-display text-[17px]/none font-bold tracking-[0.06em] uppercase disabled:cursor-default disabled:opacity-50',
  get solid() {
    return `${this.base} border-0 bg-accent text-on-accent`
  },
  get outline() {
    return `${this.base} border-[1.5px] border-line2 bg-transparent text-text`
  },
  get danger() {
    return `${this.base} border-[1.5px] border-red-400/60 bg-transparent text-red-300`
  },
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold tracking-[0.12em] text-muted uppercase">{label}</span>
      {children}
      {hint && <span className="text-sm text-faint">{hint}</span>}
    </label>
  )
}

export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 border border-line bg-card px-3">
      <span>{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-6 accent-accent" />
    </label>
  )
}

/** Full-screen panel on phones, centred card on wide screens. */
export function Sheet({ title, onClose, children, footer }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    const { overflow } = document.body.style
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = overflow
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex justify-center bg-scrim/80 md:items-center md:p-6">
      <div className="flex size-full flex-col bg-bg md:h-auto md:max-h-full md:max-w-[560px] md:border md:border-line">
        <div className="flex items-center justify-between gap-3 border-b border-line py-1 pr-1 pl-4">
          <h2 className="m-0 truncate font-display text-2xl font-extrabold uppercase">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Fechar" className="flex size-12 shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent text-text">
            <Close size={24} />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex gap-2 border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </div>
  )
}

const dateFmt = new Intl.DateTimeFormat('pt-PT', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/** "dom., 29 nov." for a YYYY-MM-DD date. */
export function formatDate(date: string): string {
  return dateFmt.format(new Date(`${date}T12:00:00Z`))
}

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']
