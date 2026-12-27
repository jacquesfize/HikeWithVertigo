export function download(content: Blob, fileName: string) {
  const url = URL.createObjectURL(content)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** "Dent de Crolles / Œille.gpx" becomes "dent-de-crolles-oeille". */
export function slug(name: string): string {
  return (
    name
      .replace(/\.gpx$/i, '')
      .replace(/œ/gi, 'oe')
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'hike'
  )
}
