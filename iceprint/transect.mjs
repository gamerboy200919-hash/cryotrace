import { archive } from './archive.mjs'

export const WIDTH = 720
export const HEIGHT = 480
// The printed 5 km bar on the 720 px NASA plates spans roughly 82 pixels.
export const KM_PER_PIXEL = 5 / 82
export const presets = {
  main: [[375, 444], [376, 298], [345, 181], [503, 32]],
  west: [[375, 444], [376, 298], [345, 181], [112, 103]],
  across: [[230, 300], [324, 300], [430, 300], [522, 300]],
}

export function transect(points) {
  const segments = []
  let length = 0
  for (let i = 1; i < points.length; i++) {
    const [x, y] = points[i - 1]
    const dx = points[i][0] - x
    const dy = points[i][1] - y
    const size = Math.hypot(dx, dy)
    if (!size) continue
    segments.push({ x, y, dx, dy, start: length, size })
    length += size
  }
  if (!length) throw new RangeError('The path needs at least two distinct points.')

  // Equal steps along the strip must mean equal distances, even around bends.
  function at(fraction) {
    const distance = Math.max(0, Math.min(1, fraction)) * length
    const s = segments.find(s => distance <= s.start + s.size) ?? segments.at(-1)
    const t = (distance - s.start) / s.size
    return [s.x + s.dx * t, s.y + s.dy * t]
  }

  function nearest(x, y) {
    let best = Infinity
    let fraction = 0
    for (const s of segments) {
      const dot = (x - s.x) * s.dx + (y - s.y) * s.dy
      const t = Math.max(0, Math.min(1, dot / (s.size * s.size)))
      const gap = Math.hypot(x - s.x - t * s.dx, y - s.y - t * s.dy)
      if (gap < best) {
        best = gap
        fraction = (s.start + t * s.size) / length
      }
    }
    return fraction
  }
  return { km: length * KM_PER_PIXEL, at, nearest }
}

// Reuse the same pixel offsets for every year. No colour classification or
// interpolation between observation dates.
export function sampleRows(path, frames, columns) {
  const offsets = Array.from({ length: columns }, (_, i) => {
    const [x, y] = path.at(i / (columns - 1))
    return (Math.round(y) * WIDTH + Math.round(x)) * 4
  })
  const pixels = new Uint8ClampedArray(columns * frames.length * 4)
  let dest = 0
  for (const frame of frames) {
    for (const src of offsets) {
      pixels[dest++] = frame[src]
      pixels[dest++] = frame[src + 1]
      pixels[dest++] = frame[src + 2]
      pixels[dest++] = 255
    }
  }
  return pixels
}

export function toHash({ points, cursor, reference }) {
  const pair = p => [archive[p.row].year, Math.round(p.fraction * 10000)]
  return '#' + [...points.flat(), ...pair(cursor), ...(reference ? pair(reference) : [])].join(',')
}

export function fromHash(hash) {
  if (!/^#\d{1,5}(,\d{1,5}){9}(,\d{1,5},\d{1,5})?$/.test(hash)) return null
  const values = hash.slice(1).split(',').map(Number)
  const points = []
  for (let i = 0; i < 8; i += 2) {
    if (values[i] >= WIDTH || values[i + 1] >= HEIGHT) return null
    points.push([values[i], values[i + 1]])
  }
  if (points.every(([x, y]) => x === points[0][0] && y === points[0][1])) return null
  const observations = []
  for (let i = 8; i < values.length; i += 2) {
    const row = archive.findIndex(s => s.year === values[i])
    if (row === -1 || values[i + 1] > 10000) return null
    observations.push({ row, fraction: values[i + 1] / 10000 })
  }
  return { points, cursor: observations[0], reference: observations[1] ?? null }
}
