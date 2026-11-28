// "Páginas": edit page text and photos. Starts with Sobre nós.

import { useState } from 'react'
import type { AdminState, PageImage, SobreContent, SobreSectionContent } from '../../shared/types'
import { pages, pageSlots } from '../content'
import type { Run } from './Admin'
import { savePages } from './api'
import { Field, Sheet, btn, input } from './ui'

const card = 'flex flex-col gap-3 border border-line p-3'
const heading = 'm-0 font-display text-xl font-bold uppercase'
const lines = (text: string) => text.split('\n').map((t) => t.trim()).filter(Boolean)

/**
 * The library id behind a content/ image URL. The repo gallery was imported into the library with
 * ids made from the file names, so "/assets/grupo-no-bunker-AbC123_x.jpg" -> "gruponobunker".
 */
function idFromUrl(state: AdminState, url: string): string {
  let name = url.split('/').pop() ?? ''
  if (url.startsWith('/assets/')) name = name.replace(/-[\w-]{8}(\.\w+)$/, '$1')
  const id = name.replace(/\.\w+$/, '').replace(/[^a-z0-9]/g, '').slice(0, 40)
  return state.images.items.some((i) => i.id === id) ? id : ''
}

/** The Sobre page from content/ (with any swapped images), in the editable shape. */
function sobreFromRepo(state: AdminState): SobreContent {
  const slots = state.images.slots ?? {}
  const imageAt = (key: string, url: string) => slots[`sobre:${key}`] || idFromUrl(state, url)
  const p = pages.sobre
  return {
    hero: { kicker: p.hero.kicker, title: p.hero.title, image: { id: imageAt('hero.image', p.hero.image), alt: p.hero.alt } },
    intro: p.intro,
    sections: p.sections.map((s, i) => ({
      kicker: s.kicker,
      title: s.title,
      text: s.text,
      images: (s.images ?? []).map((img, j) => ({ id: imageAt(`sections.${i}.images.${j}.src`, img.src), alt: img.alt })).filter((x) => x.id),
      stats: s.stats ?? [],
      tags: s.tags ?? [],
      checklist: s.checklist ?? [],
      cta: s.cta ?? null,
    })),
    strip: p.strip.map((url, i) => imageAt(`strip.${i}`, url)).filter(Boolean),
  }
}

export default function PagesTab({ state, run, busy }: { state: AdminState; run: Run; busy: boolean }) {
  const saved = state.pages.sobre ?? sobreFromRepo(state)
  const [draft, setDraft] = useState<SobreContent>(saved)
  const [section, setSection] = useState<number | 'new' | null>(null)
  const [picking, setPicking] = useState<null | ((img: PageImage) => void)>(null)
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved)
  const thumb = (id: string) => `${state.imgBase}/${id}-t`
  const set = (patch: Partial<SobreContent>) => setDraft((d) => ({ ...d, ...patch }))
  const sections = draft.sections

  function move(i: number, by: number) {
    const next = [...sections]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    set({ sections: next })
  }

  async function reset() {
    if (!confirm('Repor o texto e as fotos originais da página Sobre nós? As tuas alterações perdem-se.')) return
    if (await run(() => savePages({ version: state.pages.version }), 'Conteúdo original reposto')) {
      setDraft(sobreFromRepo(state))
    }
  }

  return (
    <div className="flex flex-col gap-4 pb-20">
      <h2 className="m-0 font-display text-3xl font-extrabold uppercase">Sobre nós</h2>

      <section className={card}>
        <h3 className={heading}>Topo</h3>
        <Field label="Etiqueta">
          <input className={input} value={draft.hero.kicker} onChange={(e) => set({ hero: { ...draft.hero, kicker: e.target.value } })} />
        </Field>
        <Field label="Título">
          <input className={input} value={draft.hero.title} onChange={(e) => set({ hero: { ...draft.hero, title: e.target.value } })} />
        </Field>
        <PhotoSlot
          label="Foto do topo"
          image={draft.hero.image}
          thumb={thumb}
          onPick={() => setPicking(() => (image: PageImage) => set({ hero: { ...draft.hero, image } }))}
        />
        <Field label="Introdução">
          <textarea className={`${input} h-28 py-2`} value={draft.intro} onChange={(e) => set({ intro: e.target.value })} />
        </Field>
      </section>

      <section className={card}>
        <h3 className={heading}>Secções</h3>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {sections.map((s, i) => (
            <li key={i} className="flex items-center gap-2 border border-line bg-card p-2">
              <button type="button" onClick={() => setSection(i)} className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left text-text">
                <span className="block text-xs font-semibold tracking-[0.12em] text-accent uppercase">
                  {String(i + 1).padStart(2, '0')} · {s.kicker}
                </span>
                <span className="block truncate font-display text-lg font-bold uppercase">{s.title || '(sem título)'}</span>
              </button>
              <button type="button" aria-label="Subir" className={`${btn.outline} w-11 px-0`} disabled={i === 0} onClick={() => move(i, -1)}>
                ↑
              </button>
              <button type="button" aria-label="Descer" className={`${btn.outline} w-11 px-0`} disabled={i === sections.length - 1} onClick={() => move(i, 1)}>
                ↓
              </button>
              <button type="button" className={`${btn.outline} px-3 text-sm`} onClick={() => setSection(i)}>
                Editar
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className={btn.outline} onClick={() => setSection('new')}>
          + Nova secção
        </button>
      </section>

      <section className={card}>
        <h3 className={heading}>Faixa de fotos</h3>
        <p className="m-0 text-sm text-muted">"Vê-nos em ação", no fim da página. Até 6 fotos.</p>
        <div className="grid grid-cols-3 gap-1.5">
          {draft.strip.map((id, i) => (
            <div key={i} className="ph relative aspect-square">
              <img src={thumb(id)} alt="" className="size-full object-cover" />
              <button
                type="button"
                aria-label="Tirar foto"
                onClick={() => set({ strip: draft.strip.filter((_, j) => j !== i) })}
                className="absolute top-1 right-1 flex size-9 cursor-pointer items-center justify-center border-0 bg-scrim/85 text-text"
              >
                ✕
              </button>
            </div>
          ))}
          {draft.strip.length < 6 && (
            <button
              type="button"
              onClick={() => setPicking(() => (img: PageImage) => set({ strip: [...draft.strip, img.id] }))}
              className="flex aspect-square cursor-pointer items-center justify-center border border-dashed border-line2 bg-transparent text-muted"
            >
              + Foto
            </button>
          )}
        </div>
      </section>

      <button type="button" className={btn.danger} disabled={busy || !state.pages.sobre} onClick={reset}>
        Repor conteúdo original
      </button>

      {dirty && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-40 flex gap-2 border-t border-line bg-bg p-3">
          <button type="button" className={`${btn.outline} flex-1`} disabled={busy} onClick={() => setDraft(saved)}>
            Desfazer
          </button>
          <button type="button" className={`${btn.solid} flex-[2]`} disabled={busy} onClick={() => void run(() => savePages({ ...state.pages, sobre: draft }))}>
            Guardar alterações
          </button>
        </div>
      )}

      {section !== null && (
        <SectionEditor
          key={String(section)}
          value={section === 'new' ? undefined : sections[section]}
          thumb={thumb}
          pickPhoto={(onPick) => setPicking(() => onPick)}
          onClose={() => setSection(null)}
          onSave={(s) => {
            set({ sections: section === 'new' ? [...sections, s] : sections.map((x, i) => (i === section ? s : x)) })
            setSection(null)
          }}
          onDelete={
            section === 'new'
              ? undefined
              : () => {
                  if (!confirm(`Apagar a secção "${sections[section].title}"?`)) return
                  set({ sections: sections.filter((_, i) => i !== section) })
                  setSection(null)
                }
          }
        />
      )}

      {picking && (
        <PhotoPicker
          state={state}
          onClose={() => setPicking(null)}
          onPick={(img) => {
            picking(img)
            setPicking(null)
          }}
        />
      )}
    </div>
  )
}

function PhotoSlot({ label, image, thumb, onPick, onRemove }: { label: string; image: PageImage; thumb: (id: string) => string; onPick: () => void; onRemove?: () => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold tracking-[0.12em] text-muted uppercase">{label}</span>
      <div className="flex items-center gap-2">
        <span className="ph size-20 shrink-0 overflow-hidden">{image.id && <img src={thumb(image.id)} alt="" className="size-full object-cover" />}</span>
        <button type="button" className={`${btn.outline} flex-1`} onClick={onPick}>
          {image.id ? 'Trocar foto' : 'Escolher foto'}
        </button>
        {onRemove && (
          <button type="button" aria-label="Tirar foto" className={`${btn.danger} w-12 px-0`} onClick={onRemove}>
            ✕
          </button>
        )}
      </div>
    </div>
  )
}

function PhotoPicker({ state, onPick, onClose }: { state: AdminState; onPick: (img: PageImage) => void; onClose: () => void }) {
  const items = [...state.images.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return (
    <Sheet title="Escolher foto" onClose={onClose}>
      {items.length === 0 && <p className="m-0 text-sm text-faint">Sem fotos. Carrega fotos no separador Fotos.</p>}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {items.map((it) => (
          <button
            key={it.id}
            type="button"
            onClick={() => onPick({ id: it.id, alt: it.alt })}
            aria-label={it.alt || 'Escolher foto'}
            className="ph aspect-square cursor-pointer overflow-hidden border-0 p-0"
          >
            <img src={`${state.imgBase}/${it.id}-t`} alt="" loading="lazy" className="size-full object-cover" />
          </button>
        ))}
      </div>
    </Sheet>
  )
}

const emptySection: SobreSectionContent = { kicker: '', title: '', text: '', images: [], stats: [], tags: [], checklist: [], cta: null }

function SectionEditor({
  value,
  thumb,
  pickPhoto,
  onSave,
  onDelete,
  onClose,
}: {
  value?: SobreSectionContent
  thumb: (id: string) => string
  pickPhoto: (onPick: (img: PageImage) => void) => void
  onSave: (s: SobreSectionContent) => void
  onDelete?: () => void
  onClose: () => void
}) {
  const start = value ?? emptySection
  const [s, setS] = useState(start)
  const [checklist, setChecklist] = useState(start.checklist.join('\n'))
  const [tags, setTags] = useState(start.tags.join('\n'))
  const [stats, setStats] = useState(start.stats.map((x) => `${x.value} | ${x.label}`).join('\n'))
  const set = (patch: Partial<SobreSectionContent>) => setS((x) => ({ ...x, ...patch }))

  function done() {
    onSave({
      ...s,
      checklist: lines(checklist),
      tags: lines(tags),
      stats: lines(stats).map((l) => {
        const [v, ...rest] = l.split('|')
        return { value: v.trim(), label: rest.join('|').trim() }
      }),
      cta: s.cta?.label.trim() ? s.cta : null,
    })
  }

  return (
    <Sheet
      title={value ? 'Editar secção' : 'Nova secção'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${btn.outline} flex-1`} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={`${btn.solid} flex-1`} disabled={!s.title.trim()} onClick={done}>
            OK
          </button>
        </>
      }
    >
      <p className="m-0 text-sm text-muted">Carrega em OK e depois em "Guardar alterações" para publicar.</p>
      <Field label="Etiqueta" hint="Texto pequeno por cima do título, ex.: O campo.">
        <input className={input} value={s.kicker} onChange={(e) => set({ kicker: e.target.value })} />
      </Field>
      <Field label="Título">
        <input className={input} value={s.title} onChange={(e) => set({ title: e.target.value })} />
      </Field>
      <Field label="Texto">
        <textarea className={`${input} h-36 py-2`} value={s.text} onChange={(e) => set({ text: e.target.value })} />
      </Field>

      {[0, 1].map((i) =>
        s.images[i] || i === s.images.length ? (
          <PhotoSlot
            key={i}
            label={`Foto ${i + 1}`}
            image={s.images[i] ?? { id: '', alt: '' }}
            thumb={thumb}
            onPick={() => pickPhoto((img) => set({ images: s.images[i] ? s.images.map((x, j) => (j === i ? img : x)) : [...s.images, img] }))}
            onRemove={s.images[i] ? () => set({ images: s.images.filter((_, j) => j !== i) }) : undefined}
          />
        ) : null,
      )}

      <Field label="Lista com visto (opcional)" hint="Um ponto por linha.">
        <textarea className={`${input} h-28 py-2`} value={checklist} onChange={(e) => setChecklist(e.target.value)} />
      </Field>
      <Field label="Etiquetas (opcional)" hint="Uma por linha, ex.: Milsim.">
        <textarea className={`${input} h-24 py-2`} value={tags} onChange={(e) => setTags(e.target.value)} />
      </Field>
      <Field label="Números (opcional)" hint='Um por linha: "valor | legenda", ex.: 5 ha | Área.'>
        <textarea className={`${input} h-24 py-2`} value={stats} onChange={(e) => setStats(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Botão (opcional)">
          <input className={input} placeholder="Texto" value={s.cta?.label ?? ''} onChange={(e) => set({ cta: { label: e.target.value, to: s.cta?.to ?? '' } })} />
        </Field>
        <Field label="Link do botão">
          <input className={input} placeholder="/como-participar" value={s.cta?.to ?? ''} onChange={(e) => set({ cta: { label: s.cta?.label ?? '', to: e.target.value } })} />
        </Field>
      </div>

      {onDelete && (
        <button type="button" className={`${btn.danger} mt-2`} onClick={onDelete}>
          Apagar secção
        </button>
      )}
    </Sheet>
  )
}

/** Slot keys of the Sobre page: hidden from "Imagens das páginas" once the page is edited here. */
export const sobreSlotKeys = new Set(pageSlots.filter((s) => s.page === 'sobre').map((s) => s.key))
