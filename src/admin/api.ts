// Calls to the Worker's admin API. In production, Cloudflare Access signs the requests in.

import type { AdminState, EventsDoc, ImagesDoc, PagesDoc } from '../../shared/types'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** Fresh state sent back when the save lost to a newer version (409). */
    readonly state?: AdminState,
  ) {
    super(message)
  }
}

async function call(path: string, init?: RequestInit): Promise<AdminState> {
  const res = await fetch(`/api/admin/${path}`, init)
  const body = await res.json().catch(() => ({}))
  if (!res.ok) throw new ApiError(body.error ?? `HTTP ${res.status}`, res.status, body.state)
  return body as AdminState
}

const putJson = (path: string, data: unknown) =>
  call(path, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) })

export const loadState = () => call('state')
export const saveEvents = (doc: EventsDoc) => putJson('events', doc)
export const saveImages = (doc: ImagesDoc) => putJson('images', doc)
export const savePages = (doc: PagesDoc) => putJson('pages', doc)
export const deleteImage = (id: string) => call(`images/${id}`, { method: 'DELETE' })

export async function uploadFile(name: string, blob: Blob): Promise<void> {
  const res = await fetch(`/api/admin/upload/${name}`, { method: 'PUT', headers: { 'content-type': blob.type }, body: blob })
  if (!res.ok) {
    const body = await res.json().catch(() => ({}))
    throw new ApiError(body.error ?? `HTTP ${res.status}`, res.status)
  }
}

/** Random id for new images and events: lowercase letters and digits. */
export function newId(length = 10): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return Array.from(bytes, (b) => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('')
}

/** Shrinks a photo in the browser before upload: WebP where supported, JPEG otherwise. */
export async function resize(file: File, maxSide: number): Promise<{ blob: Blob; w: number; h: number }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()
  const encode = (type: string) => new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.82))
  let blob = await encode('image/webp')
  if (!blob || blob.type !== 'image/webp') blob = await encode('image/jpeg')
  if (!blob) throw new Error('could not encode image')
  return { blob, w, h }
}
