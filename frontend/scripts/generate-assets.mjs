// Rasterise the SVG brand sources into compressed PNG assets.
//   npm run assets
// Outputs (public/): favicon-32.png, apple-touch-icon.png, icon-192.png, icon-512.png, brand/og-image.png
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public')
const favicon = await readFile(path.join(root, 'favicon.svg'))
const og = await readFile(path.join(root, 'brand', 'og-image.svg'))

const png = (img) => img.png({ compressionLevel: 9, palette: true, quality: 90, effort: 10 })

const jobs = [
  ['favicon-32.png', png(sharp(favicon, { density: 300 }).resize(32, 32))],
  ['apple-touch-icon.png', png(sharp(favicon, { density: 600 }).resize(180, 180))],
  ['icon-192.png', png(sharp(favicon, { density: 600 }).resize(192, 192))],
  ['icon-512.png', png(sharp(favicon, { density: 1200 }).resize(512, 512))],
  ['brand/og-image.png', png(sharp(og, { density: 96 }).resize(1200, 630))],
]
for (const [name, pipeline] of jobs) {
  const out = path.join(root, name)
  await pipeline.toFile(out)
  const { size } = await stat(out)
  console.log(`${name.padEnd(24)} ${(size / 1024).toFixed(1)} KB`)
}
