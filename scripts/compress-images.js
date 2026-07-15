// One-off: compress raw-camera-resolution stadium/hero photos in public/.
// Run with: node scripts/compress-images.js
// Not part of the app runtime — delete after use if desired.
import sharp from 'sharp'
import fs from 'fs'
import path from 'path'

const files = [
  ...fs.readdirSync('public/stadiums')
    .filter(f => /\.(jpe?g)$/i.test(f))
    .map(f => path.join('public/stadiums', f)),
  'public/hero-world-cup.jpg',
]

let totalBefore = 0
let totalAfter = 0

for (const file of files) {
  const before = fs.statSync(file).size
  const meta = await sharp(file).metadata()
  const targetWidth = meta.width > 1920 ? 1920 : meta.width
  const buf = await sharp(file)
    .resize({ width: targetWidth, withoutEnlargement: true })
    .rotate() // bake in EXIF orientation before the encoder strips metadata
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer()
  fs.writeFileSync(file, buf)
  const after = buf.length
  totalBefore += before
  totalAfter += after
  console.log(`${file}: ${(before / 1024 / 1024).toFixed(2)}MB -> ${(after / 1024 / 1024).toFixed(2)}MB`)
}

console.log('---')
console.log(`TOTAL: ${(totalBefore / 1024 / 1024).toFixed(1)}MB -> ${(totalAfter / 1024 / 1024).toFixed(1)}MB (${(100 * (1 - totalAfter / totalBefore)).toFixed(0)}% reduction)`)
