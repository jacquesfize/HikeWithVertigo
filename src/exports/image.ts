import { capture } from './captures'

const GAP = 24
const FOOT = 84

/** The map as shown, with the title and the credits map licences require. */
export async function buildImage(title: string, credits: string): Promise<Blob> {
  const blob = await capture('map')
  if (!blob) throw new Error('nothing to capture')
  const image = await createImageBitmap(blob)
  const { width, height } = image

  const canvas = document.createElement('canvas')
  canvas.width = width + GAP * 2
  canvas.height = height + GAP + FOOT
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(image, GAP, GAP)
  image.close()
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
