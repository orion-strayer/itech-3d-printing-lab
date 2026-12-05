import { supabase } from './supabase'

/** Stored in `entries.attachments` and `reports.attachments` (jsonb arrays). */
export type Attachment = { bucket: string; path: string; name: string; type: string; size: number }

export const MB = 1024 * 1024

/** Longest side of a shrunk photo. Big enough to read a nozzle or a layer line. */
const MAX_SIDE = 1600
const JPEG_QUALITY = 0.82

const isImage = (file: File) => file.type.startsWith('image/')
const isVideo = (file: File) => file.type.startsWith('video/')

/**
 * Shrinks a photo in the browser to at most 1600 px on its longest side, as JPEG.
 * Keeps the original if it is already small, is a GIF, or the browser can't decode it.
 */
export async function shrinkImage(file: File): Promise<File> {
  if (!isImage(file) || file.type === 'image/gif') return file
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    return file
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height))
  if (scale === 1 && file.size < 1 * MB) {
    bitmap.close()
    return file
  }
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
  if (!blob || blob.size >= file.size) return file
  const name = file.name.replace(/\.[^.]+$/, '') + '.jpg'
  return new File([blob], name, { type: 'image/jpeg', lastModified: file.lastModified })
}

export type PickRules = { maxBytes: number; videos: boolean }

/** Says why a picked file can't be attached, or null if it's fine (checked after shrinking). */
export function rejectReason(file: File, rules: PickRules): string | null {
  if (!isImage(file) && !(rules.videos && isVideo(file))) {
    return `${file.name}: only ${rules.videos ? 'photos and videos' : 'photos'} can be attached.`
  }
  if (file.size > rules.maxBytes) {
    const what = isVideo(file) ? 'Videos' : 'Files'
    return `${file.name} is ${(file.size / MB).toFixed(0)} MB. ${what} can be up to ${rules.maxBytes / MB} MB.`
  }
  return null
}

function safeName(name: string) {
  const cleaned = name.normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/-+/g, '-').slice(-80)
  return cleaned || 'file'
}

/** Uploads files to `<bucket>/<folder>/<random>-<name>` and returns their attachment records. */
export async function uploadFiles(
  bucket: string,
  folder: string,
  files: File[],
  onProgress?: (done: number) => void,
): Promise<Attachment[]> {
  const uploaded: Attachment[] = []
  try {
    for (const file of files) {
      const path = `${folder}/${crypto.randomUUID().slice(0, 8)}-${safeName(file.name)}`
      const { error } = await supabase!.storage.from(bucket).upload(path, file, {
        contentType: file.type,
        cacheControl: '31536000',
      })
      if (error) throw new Error(`Couldn't upload ${file.name}: ${error.message}`)
      uploaded.push({ bucket, path, name: file.name, type: file.type, size: file.size })
      onProgress?.(uploaded.length)
    }
  } catch (error) {
    // Don't leave half an upload behind.
    await removeAttachments(uploaded)
    throw error
  }
  return uploaded
}

/** Best effort: a leftover file wastes space but breaks nothing. */
export async function removeAttachments(attachments: Attachment[]) {
  const byBucket = new Map<string, string[]>()
  for (const a of attachments) byBucket.set(a.bucket, [...(byBucket.get(a.bucket) ?? []), a.path])
  await Promise.all(
    [...byBucket].map(([bucket, paths]) => supabase?.storage.from(bucket).remove(paths).catch(() => undefined)),
  )
}

export function publicUrl(attachment: Attachment) {
  return supabase!.storage.from(attachment.bucket).getPublicUrl(attachment.path).data.publicUrl
}
