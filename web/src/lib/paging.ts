/** Translate a display page to a half-open interval in the sorted source. */
export function pageWindow(total: number, requested: number, size: number, sourceSize: number) {
  if (!(size > 0 && sourceSize > 0)) throw new Error('无效的分页大小')
  const totalPages = Math.max(1, Math.ceil(total / size))
  const page = Math.min(Math.max(1, Math.floor(requested) || 1), totalPages)
  const start = (page - 1) * size
  const end = Math.min(start + size, total)
  const first = Math.floor(start / sourceSize)
  const pages = Array.from({ length: Math.ceil(end / sourceSize) - first }, (_, i) => first + i + 1)
  return { page, totalPages, start, end, pages, offset: start % sourceSize }
}

export async function readPage<T>(window: ReturnType<typeof pageWindow>, load: (page: number) => Promise<T[]>) {
  const chunks = await Promise.all(window.pages.map(load))
  return chunks.flat().slice(window.offset, window.offset + window.end - window.start)
}
