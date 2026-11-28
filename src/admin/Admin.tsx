// /admin: events, photos and settings. Protected by Cloudflare Access in production.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import type { AdminState } from '../../shared/types'
import { ApiError, loadState } from './api'
import EventsTab from './EventsTab'
import PagesTab from './PagesTab'
import PhotosTab from './PhotosTab'
import SettingsTab from './SettingsTab'

const tabs = [
  { id: 'eventos', label: 'Eventos' },
  { id: 'fotos', label: 'Fotos' },
  { id: 'paginas', label: 'Páginas' },
  { id: 'definicoes', label: 'Definições' },
] as const

type TabId = (typeof tabs)[number]['id']

/** Runs a save and reports the outcome. Each tab gets this as `run`. */
export type Run = (save: () => Promise<AdminState>, done?: string) => Promise<boolean>

export default function Admin() {
  const [state, setState] = useState<AdminState | null>(null)
  const [loadError, setLoadError] = useState('')
  const [tab, setTab] = useState<TabId>('eventos')
  const [toast, setToast] = useState<{ text: string; bad?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadState()
      .then(setState)
      .catch((e: Error) => setLoadError(e instanceof ApiError && e.status === 401 ? 'Sem sessão. Recarrega a página para entrar.' : e.message))
  }, [])

  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(id)
  }, [toast])

  const run: Run = useCallback(async (save, done = 'Guardado') => {
    setBusy(true)
    try {
      setState(await save())
      setToast({ text: done })
      return true
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.state) {
        setState(e.state)
        setToast({ text: 'Houve outra alteração entretanto. Atualizei a página; tenta de novo.', bad: true })
      } else if (e instanceof ApiError && e.status === 401) {
        setToast({ text: 'A sessão expirou. Recarrega a página.', bad: true })
      } else {
        setToast({ text: `Erro: ${(e as Error).message}`, bad: true })
      }
      return false
    } finally {
      setBusy(false)
    }
  }, [])

  return (
    <div className="min-h-dvh pb-[calc(4.5rem+env(safe-area-inset-bottom))]">
      <header className="sticky top-0 z-40 flex h-14 items-center justify-between border-b border-line bg-bg px-4">
        <Link to="/" className="font-stencil text-2xl tracking-[0.06em] text-text no-underline">
          CASM <span className="font-sans text-xs font-semibold tracking-[0.18em] text-accent uppercase">admin</span>
        </Link>
        {busy && <span className="text-sm text-muted">A guardar…</span>}
      </header>

      <main className="mx-auto w-full max-w-[720px] px-4 pt-4">
        {loadError && <p className="border border-red-400/60 p-4 text-red-300">{loadError}</p>}
        {!state && !loadError && <div className="ph h-64" aria-label="A carregar" />}
        {state && tab === 'eventos' && <EventsTab state={state} run={run} busy={busy} />}
        {state && tab === 'fotos' && <PhotosTab state={state} run={run} busy={busy} setBusy={setBusy} />}
        {state && tab === 'paginas' && <PagesTab key={state.pages.version} state={state} run={run} busy={busy} />}
        {state && tab === 'definicoes' && <SettingsTab state={state} run={run} busy={busy} />}
      </main>

      {toast && (
        <div
          role="status"
          className={`fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-[560px] border px-4 py-3 ${
            toast.bad ? 'border-red-400/60 bg-card text-red-200' : 'border-accent bg-card text-text'
          }`}
        >
          {toast.text}
        </div>
      )}

      <nav aria-label="Secções" className="fixed inset-x-0 bottom-0 z-40 flex border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? 'page' : undefined}
            className={`h-16 min-w-0 flex-1 cursor-pointer border-0 bg-transparent px-1 font-display text-[15px] font-bold tracking-[0.04em] uppercase ${
              tab === t.id ? 'text-accent shadow-[inset_0_3px_0_var(--color-accent)]' : 'text-muted'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>
    </div>
  )
}
