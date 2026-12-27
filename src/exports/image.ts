import { capture } from './captures'

const GAP = 24
const FOOT = 84

/** Map and section side by side, with the title and the credits map licences require. */
export async function buildImage(title: string, credits: string): Promise<Blob> {
  const blobs = [await capture('map'), await capture('preview')].filter((b) => b !== null)
  if (!blobs.length) throw new Error('nothing to capture')
  const images = await Promise.all(blobs.map((b) => createImageBitmap(b)))
  const height = Math.max(...images.map((i) => i.height))
  const widths = images.map((i) => Math.round((i.width * height) / i.height))

  const canvas = document.createElement('canvas')
  canvas.width = widths.reduce((sum, w) => sum + w, 0) + GAP * (images.length + 1)
  canvas.height = height + GAP + FOOT
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  let x = GAP
  images.forEach((image, i) => {
    ctx.drawImage(image, x, GAP, widths[i]!, height)
    x += widths[i]! + GAP
    image.close()
  })
  ctx.fillStyle = '#12343b'
  const inner = canvas.width - 2 * GAP
  ctx.font = "700 26px 'Overpass Variable', sans-serif"
  ctx.fillText(title, GAP, GAP + height + 36, inner)
  ctx.font = "400 17px 'Overpass Variable', sans-serif"
  ctx.fillText(credits, GAP, GAP + height + 64, inner)

  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('encoding failed'))), 'image/png'),
  )
}
