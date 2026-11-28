import { useState } from 'react'
import type { AdminEvent, AdminState, EventsDoc, OneOffEvent, WeeklyGame } from '../../shared/types'
import type { Run } from './Admin'
import { newId, saveEvents } from './api'
import { Field, Sheet, Toggle, btn, formatDate, input } from './ui'

type Editing = { mode: 'edit'; event: AdminEvent } | { mode: 'new'; from?: AdminEvent }

const statusLabel: Record<AdminEvent['status'], string> = {
  auto: 'Automático',
  pending: 'Automático',
  edited: 'Editado',
  cancelled: 'Cancelado',
}

export default function EventsTab({ state, run, busy }: { state: AdminState; run: Run; busy: boolean }) {
  const [editing, setEditing] = useState<Editing | null>(null)

  return (
    <div className="flex flex-col gap-3">
      <button type="button" className={btn.solid} onClick={() => setEditing({ mode: 'new' })}>
        + Novo evento
      </button>

      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {state.upcoming.map((ev) => (
          <li key={ev.key}>
            <button
              type="button"
              onClick={() => setEditing({ mode: 'edit', event: ev })}
              className={`flex w-full cursor-pointer items-center gap-3 border border-line bg-card p-2 text-left text-text ${ev.status === 'cancelled' ? 'opacity-55' : ''}`}
            >
              <span className="ph size-16 shrink-0 overflow-hidden">
                {ev.image && <img src={ev.image} alt="" loading="lazy" className="size-full object-cover" />}
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[13px] font-semibold tracking-[0.08em] text-accent uppercase">
                  {formatDate(ev.date)} · {ev.start}–{ev.end}
                </span>
                <span className={`truncate font-display text-xl/tight font-bold uppercase ${ev.status === 'cancelled' ? 'line-through' : ''}`}>{ev.title}</span>
                <span className="text-xs text-muted">
                  {ev.kind === 'weekly' ? 'Jogo semanal' : 'Evento'} · {statusLabel[ev.status]}
                </span>
              </span>
              <span aria-hidden="true" className="flex h-10 shrink-0 items-center border-[1.5px] border-line2 px-3 font-display text-sm font-bold tracking-[0.06em] text-text uppercase">
                Editar
              </span>
            </button>
          </li>
        ))}
      </ul>

      {editing && (
        <EventEditor
          key={editing.mode === 'edit' ? editing.event.key : 'new'}
          state={state}
          editing={editing}
          busy={busy}
          run={run}
          onClose={() => setEditing(null)}
          onDuplicate={(from) => setEditing({ mode: 'new', from })}
        />
      )}
    </div>
  )
}

type Form = {
  date: string
  start: string
  end: string
  title: string
  image: string
  location: string
  type: string
  summary: string
  cancelled: boolean
}

function initialForm(state: AdminState, editing: Editing): Form {
  const w = state.events.weekly
  const src = editing.mode === 'edit' ? editing.event : editing.from
  if (!src) {
    return { date: '', start: w.start, end: w.end, title: '', image: '', location: w.location, type: 'Evento', summary: '', cancelled: false }
  }
  const game = src.kind === 'weekly' ? state.events.weeklyGames[src.date] : undefined
  const oneOff = src.kind === 'oneoff' ? state.events.events.find((e) => e.id === src.key) : undefined
  return {
    date: src.date,
    start: src.start,
    end: src.end,
    title: src.title,
    image: game?.image ?? oneOff?.image ?? src.imageId,
    location: src.location,
    type: src.type,
    summary: src.summary,
    cancelled: editing.mode === 'edit' && src.status === 'cancelled',
  }
}

function pick<T>(items: T[], not?: T): T | undefined {
  const pool = items.length > 1 ? items.filter((x) => x !== not) : items
  return pool[Math.floor(Math.random() * pool.length)]
}

function EventEditor({
  state,
  editing,
  busy,
  run,
  onClose,
  onDuplicate,
}: {
  state: AdminState
  editing: Editing
  busy: boolean
  run: Run
  onClose: () => void
  onDuplicate: (from: AdminEvent) => void
}) {
  const [form, setForm] = useState<Form>(() => initialForm(state, editing))
  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }))
  const weekly = editing.mode === 'edit' && editing.event.kind === 'weekly' ? editing.event : undefined
  const existing = editing.mode === 'edit' ? editing.event : undefined
  const pool = state.images.items.filter((i) => i.eventPool).map((i) => i.id)
  const valid = form.title.trim() && form.date && form.start && form.end && form.end > form.start

  async function submit() {
    const doc: EventsDoc = structuredClone(state.events)
    if (weekly) {
      const w = doc.weekly
      const game: WeeklyGame = { title: form.title.trim(), image: form.image, edited: true }
      if (form.cancelled) game.cancelled = true
      if (form.start !== w.start) game.start = form.start
      if (form.end !== w.end) game.end = form.end
      if (form.location !== w.location) game.location = form.location
      if (form.summary !== w.summary) game.summary = form.summary
      doc.weeklyGames[weekly.date] = game
    } else {
      const event: OneOffEvent = {
        id: existing?.key ?? newId(8),
        date: form.date,
        start: form.start,
        end: form.end,
        title: form.title.trim(),
        image: form.image,
        location: form.location,
        type: form.type,
        summary: form.summary,
      }
      doc.events = [...doc.events.filter((e) => e.id !== event.id), event]
    }
    if (await run(() => saveEvents(doc))) onClose()
  }

  async function reroll() {
    if (!weekly) return
    const doc: EventsDoc = structuredClone(state.events)
    delete doc.weeklyGames[weekly.date]
    if (await run(() => saveEvents(doc), 'Novo título e foto sorteados')) onClose()
  }

  async function remove() {
    if (!existing || existing.kind !== 'oneoff' || !confirm(`Apagar "${existing.title}"?`)) return
    const doc: EventsDoc = structuredClone(state.events)
    doc.events = doc.events.filter((e) => e.id !== existing.key)
    if (await run(() => saveEvents(doc), 'Evento apagado')) onClose()
  }

  const title = weekly ? `Jogo · ${formatDate(weekly.date)}` : existing ? 'Editar evento' : 'Novo evento'

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${btn.outline} flex-1`} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={`${btn.solid} flex-1`} disabled={busy || !valid} onClick={submit}>
            Guardar
          </button>
        </>
      }
    >
      {weekly && (
        <p className="m-0 text-sm text-muted">
          Alterações aqui só afetam este jogo. O dia e a hora habituais estão em Definições.
        </p>
      )}

      <Field label="Título">
        <div className="flex gap-2">
          <input className={input} value={form.title} onChange={(e) => set({ title: e.target.value })} />
          {state.events.titles.length > 0 && (
            <button
              type="button"
              aria-label="Sortear título"
              title="Sortear título"
              className={`${btn.outline} w-12 shrink-0 px-0 text-xl`}
              onClick={() => set({ title: pick(state.events.titles, form.title) ?? form.title })}
            >
              🎲
            </button>
          )}
        </div>
      </Field>

      {!weekly && (
        <Field label="Data">
          <input type="date" className={input} value={form.date} onChange={(e) => set({ date: e.target.value })} />
        </Field>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Field label="Início">
          <input type="time" className={input} value={form.start} onChange={(e) => set({ start: e.target.value })} />
        </Field>
        <Field label="Fim">
          <input type="time" className={input} value={form.end} onChange={(e) => set({ end: e.target.value })} />
        </Field>
      </div>

      <Field label="Local">
        <input className={input} value={form.location} onChange={(e) => set({ location: e.target.value })} />
      </Field>

      {!weekly && (
        <Field label="Tipo" hint="Aparece por cima do título, ex.: Feriado, Limpeza do campo.">
          <input className={input} value={form.type} onChange={(e) => set({ type: e.target.value })} />
        </Field>
      )}

      <Field label="Descrição" hint="Uma linha em branco separa parágrafos.">
        <textarea className={`${input} h-32 py-2`} value={form.summary} onChange={(e) => set({ summary: e.target.value })} />
      </Field>

      <ImagePicker state={state} value={form.image} pool={pool} allowRandom={!weekly} onChange={(image) => set({ image })} />

      {weekly && <Toggle label="Cancelar este jogo" checked={form.cancelled} onChange={(cancelled) => set({ cancelled })} />}

      <div className="flex flex-col gap-2 border-t border-line pt-4">
        {existing && (
          <button type="button" className={btn.outline} disabled={busy} onClick={() => onDuplicate(existing)}>
            Criar evento a partir deste
          </button>
        )}
        {weekly && weekly.status !== 'pending' && (
          <button type="button" className={btn.outline} disabled={busy} onClick={reroll}>
            Sortear título e foto de novo
          </button>
        )}
        {existing?.kind === 'oneoff' && (
          <button type="button" className={btn.danger} disabled={busy} onClick={remove}>
            Apagar evento
          </button>
        )}
      </div>
    </Sheet>
  )
}

function ImagePicker({
  state,
  value,
  pool,
  allowRandom,
  onChange,
}: {
  state: AdminState
  value: string
  pool: string[]
  allowRandom: boolean
  onChange: (id: string) => void
}) {
  const [all, setAll] = useState(false)
  const ids = all ? state.images.items.map((i) => i.id) : pool
  const thumb = (id: string) => `${state.imgBase}/${id}-t`
  const tile = (on: boolean) => `ph relative aspect-square cursor-pointer overflow-hidden border-0 p-0 ${on ? 'outline-3 -outline-offset-3 outline-accent' : ''}`

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] font-semibold tracking-[0.12em] text-muted uppercase">Foto</span>
        <div className="flex gap-2">
          {pool.length > 1 && (
            <button type="button" className={`${btn.outline} h-10 px-3 text-sm`} onClick={() => onChange(pick(pool, value) ?? value)}>
              🎲 Sortear
            </button>
          )}
          <button type="button" className={`${btn.outline} h-10 px-3 text-sm`} onClick={() => setAll(!all)}>
            {all ? 'Só de eventos' : 'Todas'}
          </button>
        </div>
      </div>
      {ids.length === 0 && <p className="m-0 text-sm text-faint">Sem fotos. Carrega fotos no separador Fotos e marca-as para eventos.</p>}
      <div className="grid grid-cols-4 gap-1.5">
        {allowRandom && (
          <button type="button" onClick={() => onChange('')} className={`${tile(value === '')} flex items-center justify-center bg-card text-sm text-muted`}>
            Aleatória
          </button>
        )}
        {ids.map((id) => (
          <button key={id} type="button" onClick={() => onChange(id)} className={tile(value === id)} aria-pressed={value === id} aria-label="Escolher foto">
            <img src={thumb(id)} alt="" loading="lazy" className="size-full object-cover" />
          </button>
        ))}
      </div>
    </div>
  )
}
