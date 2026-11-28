import { useRef, useState } from 'react'
import type { AdminState, ImageItem, ImagesDoc } from '../../shared/types'
import type { Run } from './Admin'
import { deleteImage, newId, resize, saveImages, uploadFile } from './api'
import { Field, Sheet, Toggle, btn, input } from './ui'

const FULL_SIDE = 2000
const THUMB_SIDE = 600

const filters = [
  { id: 'todas', label: 'Todas', test: () => true },
  { id: 'galeria', label: 'Galeria', test: (i: ImageItem) => !!i.album },
  { id: 'eventos', label: 'Eventos', test: (i: ImageItem) => i.eventPool },
  { id: 'inicio', label: 'Início', test: (i: ImageItem) => i.hero },
] as const

type Flags = Pick<ImageItem, 'album' | 'hero' | 'eventPool'>

export default function PhotosTab({ state, run, busy, setBusy }: { state: AdminState; run: Run; busy: boolean; setBusy: (b: boolean) => void }) {
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('todas')
  const [editing, setEditing] = useState<ImageItem | null>(null)
  const [uploadFlags, setUploadFlags] = useState<Flags>({ album: '', hero: false, eventPool: true })
  const [progress, setProgress] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const items = [...state.images.items]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .filter(filters.find((f) => f.id === filter)!.test)

  async function upload(files: FileList) {
    const added: ImageItem[] = []
    const failed: string[] = []
    setBusy(true)
    try {
      let n = 0
      for (const file of files) {
        setProgress(`A carregar ${++n} de ${files.length}…`)
        try {
          const id = newId()
          const full = await resize(file, FULL_SIDE)
          const thumb = await resize(file, THUMB_SIDE)
          await Promise.all([uploadFile(id, full.blob), uploadFile(`${id}-t`, thumb.blob)])
          added.push({ id, w: full.w, h: full.h, alt: '', ...uploadFlags, createdAt: new Date().toISOString() })
        } catch (e) {
          console.error(e)
          failed.push(file.name)
        }
      }
    } finally {
      setProgress('')
      setBusy(false)
    }
    if (added.length) {
      const doc: ImagesDoc = { ...state.images, items: [...state.images.items, ...added] }
      await run(() => saveImages(doc), `${added.length} ${added.length === 1 ? 'foto carregada' : 'fotos carregadas'}`)
    }
    if (failed.length) alert(`Não foi possível carregar: ${failed.join(', ')}`)
  }

  return (
    <div className="flex flex-col gap-4">
      <section className="flex flex-col gap-3 border border-line p-3">
        <h2 className="m-0 font-display text-xl font-bold uppercase">Carregar fotos</h2>
        <FlagsEditor state={state} flags={uploadFlags} onChange={setUploadFlags} />
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files?.length) void upload(e.target.files)
            e.target.value = ''
          }}
        />
        <button type="button" className={btn.solid} disabled={busy} onClick={() => fileRef.current?.click()}>
          {progress || 'Escolher fotos'}
        </button>
      </section>

      <div role="group" aria-label="Filtrar fotos" className="flex gap-2 overflow-x-auto">
        {filters.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`h-11 shrink-0 cursor-pointer border-[1.5px] px-4 font-display text-base font-bold tracking-[0.06em] uppercase ${
              filter === f.id ? 'border-accent bg-accent text-on-accent' : 'border-line2 bg-transparent text-text'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {items.length === 0 && <p className="m-0 border border-dashed border-line2 p-6 text-center text-muted">Sem fotos aqui.</p>}
      <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
        {items.map((it) => (
          <button key={it.id} type="button" onClick={() => setEditing(it)} className="ph relative aspect-square cursor-pointer overflow-hidden border-0 p-0" aria-label="Editar foto">
            <img src={`${state.imgBase}/${it.id}-t`} alt={it.alt} loading="lazy" className="size-full object-cover" />
            <span className="absolute inset-x-0 bottom-0 flex gap-1 p-1">
              {it.album && <Badge>G</Badge>}
              {it.eventPool && <Badge>E</Badge>}
              {it.hero && <Badge>I</Badge>}
            </span>
          </button>
        ))}
      </div>
      <p className="m-0 text-sm text-faint">G = galeria · E = eventos · I = destaque no início</p>

      {editing && <PhotoEditor key={editing.id} state={state} item={editing} busy={busy} run={run} onClose={() => setEditing(null)} />}
    </div>
  )
}

function Badge({ children }: { children: string }) {
  return <span className="bg-accent px-1.5 py-0.5 font-display text-xs/none font-bold text-on-accent">{children}</span>
}

/** Album, events and home toggles, shared by the upload panel and the photo editor. */
function FlagsEditor({ state, flags, onChange }: { state: AdminState; flags: Flags; onChange: (f: Flags) => void }) {
  return (
    <>
      <Field label="Galeria">
        <select className={input} value={flags.album} onChange={(e) => onChange({ ...flags, album: e.target.value })}>
          <option value="">Não mostrar na galeria</option>
          {state.images.albums.map((a) => (
            <option key={a.slug} value={a.slug}>
              Álbum: {a.title}
            </option>
          ))}
        </select>
      </Field>
      {state.images.albums.length === 0 && <p className="m-0 -mt-2 text-sm text-faint">Cria álbuns em Definições.</p>}
      <Toggle label="Usar em eventos" checked={flags.eventPool} onChange={(eventPool) => onChange({ ...flags, eventPool })} />
      <Toggle label="Destaque no início" checked={flags.hero} onChange={(hero) => onChange({ ...flags, hero })} />
    </>
  )
}

function PhotoEditor({ state, item, busy, run, onClose }: { state: AdminState; item: ImageItem; busy: boolean; run: Run; onClose: () => void }) {
  const [draft, setDraft] = useState(item)

  async function save() {
    const doc: ImagesDoc = { ...state.images, items: state.images.items.map((i) => (i.id === item.id ? draft : i)) }
    if (await run(() => saveImages(doc))) onClose()
  }

  async function remove() {
    if (!confirm('Apagar esta foto? Não dá para desfazer.')) return
    if (await run(() => deleteImage(item.id), 'Foto apagada')) onClose()
  }

  return (
    <Sheet
      title="Foto"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={`${btn.outline} flex-1`} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={`${btn.solid} flex-1`} disabled={busy} onClick={save}>
            Guardar
          </button>
        </>
      }
    >
      <img src={`${state.imgBase}/${item.id}`} alt={item.alt} className="ph max-h-[45dvh] w-full object-contain" />
      <Field label="Descrição" hint="Para quem usa leitor de ecrã e para a galeria.">
        <input className={input} value={draft.alt} onChange={(e) => setDraft({ ...draft, alt: e.target.value })} />
      </Field>
      <FlagsEditor state={state} flags={draft} onChange={(f) => setDraft({ ...draft, ...f })} />
      <button type="button" className={`${btn.danger} mt-2`} disabled={busy} onClick={remove}>
        Apagar foto
      </button>
    </Sheet>
  )
}
