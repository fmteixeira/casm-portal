import { useState } from 'react'
import type { AdminState, Album, EventsDoc, ImagesDoc, Weekly } from '../../shared/types'
import type { Run } from './Admin'
import { saveEvents, saveImages } from './api'
import { pageSlots, type PageSlot } from '../content'
import { sobreSlotKeys } from './PagesTab'
import { Field, Sheet, WEEKDAYS, btn, input } from './ui'

const section = 'flex flex-col gap-3 border border-line p-3'
const heading = 'm-0 font-display text-xl font-bold uppercase'

export default function SettingsTab({ state, run, busy }: { state: AdminState; run: Run; busy: boolean }) {
  return (
    <div className="flex flex-col gap-4">
      <WeeklyForm state={state} run={run} busy={busy} />
      <TitlesForm state={state} run={run} busy={busy} />
      <AlbumsForm state={state} run={run} busy={busy} />
      <PageImagesForm state={state} run={run} busy={busy} />
    </div>
  )
}

function WeeklyForm({ state, run, busy }: { state: AdminState; run: Run; busy: boolean }) {
  const [w, setW] = useState<Weekly>(state.events.weekly)
  const set = (patch: Partial<Weekly>) => setW((x) => ({ ...x, ...patch }))
  const changed = JSON.stringify(w) !== JSON.stringify(state.events.weekly)

  function save() {
    const moving = w.weekday !== state.events.weekly.weekday
    if (moving && !confirm(`Mudar os jogos para ${WEEKDAYS[w.weekday]}? Os jogos futuros não editados mudam de dia.`)) return
    const doc: EventsDoc = { ...state.events, weekly: w }
    void run(() => saveEvents(doc))
  }

  return (
    <section className={section}>
      <h2 className={heading}>Jogo semanal</h2>
      <p className="m-0 text-sm text-muted">Hora dos Açores. Aplica-se a todos os jogos futuros, exceto os que editaste à mão.</p>
      <Field label="Dia">
        <select className={input} value={w.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
          {WEEKDAYS.map((d, i) => (
            <option key={d} value={i}>
              {d}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Início">
          <input type="time" className={input} value={w.start} onChange={(e) => set({ start: e.target.value })} />
        </Field>
        <Field label="Fim">
          <input type="time" className={input} value={w.end} onChange={(e) => set({ end: e.target.value })} />
        </Field>
      </div>
      <Field label="Local">
        <input className={input} value={w.location} onChange={(e) => set({ location: e.target.value })} />
      </Field>
      <Field label="Etiqueta" hint="Aparece por cima do título, ex.: Jogo de domingo.">
        <input className={input} value={w.type} onChange={(e) => set({ type: e.target.value })} />
      </Field>
      <Field label="Descrição habitual">
        <textarea className={`${input} h-28 py-2`} value={w.summary} onChange={(e) => set({ summary: e.target.value })} />
      </Field>
      <button type="button" className={btn.solid} disabled={busy || !changed || w.end <= w.start} onClick={save}>
        Guardar
      </button>
    </section>
  )
}

function TitlesForm({ state, run, busy }: { state: AdminState; run: Run; busy: boolean }) {
  const saved = state.events.titles.join('\n')
  const [text, setText] = useState(saved)
  const [monthEnd, setMonthEnd] = useState(state.events.monthEndTitle ?? '')
  const titles = text.split('\n').map((t) => t.trim()).filter(Boolean)
  const changed = titles.join('\n') !== saved || monthEnd.trim() !== (state.events.monthEndTitle ?? '')

  return (
    <section className={section}>
      <h2 className={heading}>Títulos automáticos</h2>
      <p className="m-0 text-sm text-muted">Um por linha. Cada jogo novo recebe um título desta lista, sem repetir até a lista acabar.</p>
      <textarea className={`${input} h-56 py-2`} value={text} onChange={(e) => setText(e.target.value)} />
      <Field label="Último jogo do mês" hint="{mês} é trocado pelo nome do mês. Vazio: usa a lista como os outros jogos.">
        <input className={input} value={monthEnd} placeholder="Operação Final de {mês}" onChange={(e) => setMonthEnd(e.target.value)} />
      </Field>
      <button
        type="button"
        className={btn.solid}
        disabled={busy || !changed}
        onClick={() => void run(() => saveEvents({ ...state.events, titles, monthEndTitle: monthEnd.trim() }))}
      >
        Guardar títulos
      </button>
    </section>
  )
}

function slug(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

function AlbumsForm({ state, run, busy }: { state: AdminState; run: Run; busy: boolean }) {
  const [name, setName] = useState('')
  const { albums, items } = state.images
  const count = (a: Album) => items.filter((i) => i.album === a.slug).length
  const save = (doc: ImagesDoc, done?: string) => run(() => saveImages(doc), done)

  async function add() {
    const title = name.trim()
    let s = slug(title) || 'album'
    while (albums.some((a) => a.slug === s)) s += '-2'
    if (await save({ ...state.images, albums: [...albums, { slug: s, title }] }, 'Álbum criado')) setName('')
  }

  function rename(a: Album) {
    const title = prompt('Novo nome do álbum', a.title)?.trim()
    if (!title || title === a.title) return
    void save({ ...state.images, albums: albums.map((x) => (x.slug === a.slug ? { ...x, title } : x)) })
  }

  function remove(a: Album) {
    if (!confirm(`Apagar o álbum "${a.title}"? As fotos ficam guardadas, só saem da galeria.`)) return
    void save(
      {
        ...state.images,
        albums: albums.filter((x) => x.slug !== a.slug),
        items: items.map((i) => (i.album === a.slug ? { ...i, album: '' } : i)),
      },
      'Álbum apagado',
    )
  }

  function move(i: number, by: number) {
    const next = [...albums]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    void save({ ...state.images, albums: next })
  }

  return (
    <section className={section}>
      <h2 className={heading}>Álbuns da galeria</h2>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {albums.map((a, i) => (
          <li key={a.slug} className="flex items-center gap-2 border border-line bg-card p-2">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{a.title}</span>
              <span className="text-xs text-muted">{count(a)} fotos</span>
            </span>
            <button type="button" aria-label="Subir" className={`${btn.outline} w-11 px-0`} disabled={busy || i === 0} onClick={() => move(i, -1)}>
              ↑
            </button>
            <button type="button" aria-label="Descer" className={`${btn.outline} w-11 px-0`} disabled={busy || i === albums.length - 1} onClick={() => move(i, 1)}>
              ↓
            </button>
            <button type="button" className={`${btn.outline} px-3 text-sm`} disabled={busy} onClick={() => rename(a)}>
              Nome
            </button>
            <button type="button" aria-label="Apagar álbum" className={`${btn.danger} w-11 px-0`} disabled={busy} onClick={() => remove(a)}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <input className={input} placeholder="Nome do novo álbum" value={name} onChange={(e) => setName(e.target.value)} />
        <button type="button" className={`${btn.solid} shrink-0`} disabled={busy || !name.trim()} onClick={add}>
          Criar
        </button>
      </div>
    </section>
  )
}

/** Swaps the fixed images on the site's pages (headers, Sobre timeline, activity tiles) for library photos. */
function PageImagesForm({ state, run, busy }: { state: AdminState; run: Run; busy: boolean }) {
  const [editing, setEditing] = useState<PageSlot | null>(null)
  const slots = state.images.slots ?? {}
  const known = new Set(state.images.items.map((i) => i.id))
  const current = (s: PageSlot) => (known.has(slots[s.key]) ? slots[s.key] : '')
  const thumb = (s: PageSlot) => (current(s) ? `${state.imgBase}/${current(s)}-t` : s.url)

  async function choose(slot: PageSlot, id: string) {
    const next = { ...slots }
    if (id) next[slot.key] = id
    else delete next[slot.key]
    if (await run(() => saveImages({ ...state.images, slots: next }), id ? 'Imagem trocada' : 'Imagem original reposta')) setEditing(null)
  }

  return (
    <section className={section}>
      <h2 className={heading}>Imagens das páginas</h2>
      <p className="m-0 text-sm text-muted">As fotos fixas do site. Toca numa para a trocar por uma foto da biblioteca.</p>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {pageSlots.filter((s) => !(state.pages.sobre && sobreSlotKeys.has(s.key))).map((s) => (
          <li key={s.key}>
            <button
              type="button"
              onClick={() => setEditing(s)}
              className="flex w-full cursor-pointer items-center gap-3 border border-line bg-card p-2 text-left text-text"
            >
              <img src={thumb(s)} alt="" loading="lazy" className="ph size-14 shrink-0 object-cover" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{s.label}</span>
                <span className="text-xs text-muted">{current(s) ? 'Trocada' : 'Original'}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>

      {editing && (
        <Sheet
          title={editing.label}
          onClose={() => setEditing(null)}
          footer={
            <button type="button" className={`${btn.outline} flex-1`} disabled={busy || !current(editing)} onClick={() => choose(editing, '')}>
              Repor original
            </button>
          }
        >
          <img src={thumb(editing)} alt="" className="ph max-h-[30dvh] w-full object-contain" />
          <p className="m-0 text-sm text-muted">Escolhe a nova foto:</p>
          {state.images.items.length === 0 && <p className="m-0 text-sm text-faint">Sem fotos. Carrega fotos no separador Fotos.</p>}
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {[...state.images.items]
              .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
              .map((it) => (
                <button
                  key={it.id}
                  type="button"
                  disabled={busy}
                  onClick={() => choose(editing, it.id)}
                  aria-label={it.alt || 'Escolher foto'}
                  className={`ph aspect-square cursor-pointer overflow-hidden border-0 p-0 ${current(editing) === it.id ? 'outline-3 -outline-offset-3 outline-accent' : ''}`}
                >
                  <img src={`${state.imgBase}/${it.id}-t`} alt="" loading="lazy" className="size-full object-cover" />
                </button>
              ))}
          </div>
        </Sheet>
      )}
    </section>
  )
}
