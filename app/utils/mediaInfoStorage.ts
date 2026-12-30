export type MediaType = 'image' | 'video'

export type MediaInfo = {
  media_id: number
  company_code: string
  type: MediaType
  file_name: string
  file_extension: string
  thumbnail_url?: string | null
  thumb_url?: string | null
  file_url?: string
}

const storageKeys: Record<MediaType, string> = {
  image: 'dam.uploaded-media.image',
  video: 'dam.uploaded-media.video'
}

function isMediaInfo(value: unknown): value is MediaInfo {
  if (!value || typeof value !== 'object') return false

  const item = value as Record<string, unknown>
  return Number.isSafeInteger(item.media_id)
    && typeof item.company_code === 'string'
    && (item.type === 'image' || item.type === 'video')
    && typeof item.file_name === 'string'
    && typeof item.file_extension === 'string'
    && (item.thumbnail_url === undefined || item.thumbnail_url === null || typeof item.thumbnail_url === 'string')
    && (item.thumb_url === undefined || item.thumb_url === null || typeof item.thumb_url === 'string')
    && (item.file_url === undefined || typeof item.file_url === 'string')
}

export function readUploadedMedia(type: MediaType): MediaInfo[] {
  const saved = localStorage.getItem(storageKeys[type])
  if (saved === null) return []

  let parsed: unknown
  try {
    parsed = JSON.parse(saved)
  } catch {
    throw new Error(`Saved ${type} media data is not valid JSON.`)
  }

  if (!Array.isArray(parsed) || !parsed.every(isMediaInfo)) {
    throw new Error(`Saved ${type} media data has an invalid format.`)
  }

  return parsed
}

export function saveUploadedMedia(type: MediaType, mediaInfo: MediaInfo) {
  if (!isMediaInfo(mediaInfo) || mediaInfo.type !== type) {
    throw new Error(`The uploaded ${type} media details are invalid.`)
  }

  const current = readUploadedMedia(type)
  const next = [
    mediaInfo,
    ...current.filter(item =>
      item.media_id !== mediaInfo.media_id || item.company_code !== mediaInfo.company_code
    )
  ]

  localStorage.setItem(storageKeys[type], JSON.stringify(next))
}

export function removeUploadedMedia(type: MediaType, companyCode: string, mediaId: number) {
  const current = readUploadedMedia(type)
  const next = current.filter(item =>
    item.company_code !== companyCode || item.media_id !== mediaId
  )

  localStorage.setItem(storageKeys[type], JSON.stringify(next))
}
