import { archive } from './archive.mjs'

export function saveImage({ points, cursor, reference }, path, scene, strips) {
  const sheet = document.createElement('canvas')
  sheet.width = 1560
  sheet.height = 780
  const ctx = sheet.getContext('2d')
  const text = (label, x, y, font = '18px monospace', color = '#bfd2da') => {
    ctx.fillStyle = color
    ctx.font = font
    ctx.fillText(label, x, y)
  }
  const year = p => archive[p.row].year
  const distance = p => (path.km * p.fraction).toFixed(1)
  const orange = '#ff9958'
  ctx.fillStyle = '#0b1116'
  ctx.fillRect(0, 0, sheet.width, sheet.height)
  text('Iceprint   /   Columbia Glacier, Alaska', 40, 60, '42px Georgia', '#fff')
  text('CRYOTRACE    /    LANDSAT    1986 – 2024', 1080, 54, '18px monospace', '#a1edda')
  text('Satellite view  ·  ' + year(cursor), 40, 106)
  text('A   0 km', 840, 106)
  text('≈ ' + path.km.toFixed(1) + ' km   B', 1360, 106)
  ctx.save()
  ctx.translate(40, 124)
  ctx.drawImage(scene, 0, 0)
  ctx.beginPath()
  for (const [x, y] of points) ctx.lineTo(x, y)
  ctx.strokeStyle = '#102330'
  ctx.lineWidth = 5
  ctx.stroke()
  ctx.setLineDash([8, 5])
  ctx.strokeStyle = 'white'
  ctx.lineWidth = 3
  ctx.stroke()
  ctx.setLineDash([])
  for (const [i, letter] of [[0, 'A'], [3, 'B']]) {
    const [x, y] = points[i]
    ctx.fillStyle = '#0b1116'
    ctx.fillRect(x - 12, y - 13, 24, 26)
    text(letter, x - 6, y + 7, 'bold 20px monospace', '#fff')
  }
  ctx.beginPath()
  ctx.arc(...path.at(cursor.fraction), 7, 0, Math.PI * 2)
  ctx.fillStyle = orange
  ctx.fill()
  ctx.stroke()
  ctx.restore()

  ctx.imageSmoothingEnabled = false
  ctx.drawImage(strips, 840, 124, 680, 480)
  const rowHeight = 480 / archive.length
  archive.forEach(({ year }, i) => {
    if (i % 2 === 0) text(year, 778, 130 + (i + 0.5) * rowHeight)
  })
  function marker(p, color) {
    const x = 840 + p.fraction * 680
    const y = 124 + p.row * rowHeight
    ctx.lineWidth = 2
    ctx.strokeStyle = color
    ctx.strokeRect(840, y, 680, rowHeight)
    ctx.fillStyle = color
    ctx.fillRect(x - 6, y + rowHeight / 2 - 6, 12, 12)
    ctx.strokeStyle = '#0b1116'
    ctx.strokeRect(x - 6, y + rowHeight / 2 - 6, 12, 12)
  }
  if (reference) marker(reference, 'white')
  marker(cursor, orange)
  text('Cursor  ·  ' + year(cursor) + '  /  ' + distance(cursor) + ' km from A', 40, 654, '20px monospace', orange)
  if (reference) {
    const delta = Math.abs(cursor.fraction - reference.fraction) * path.km
    text('Pin  ·  ' + year(reference) + '  /  ' + distance(reference) + ' km from A     |     Separation ≈ ' +
      delta.toFixed(1) + ' km', 700, 654, '20px monospace', '#fff')
  }
  text('Each row samples one image along A–B. Year gaps vary. Distances are approximate, based on the printed scale bar.', 40, 707)
  text('NASA Earth Observatory images by Jesse Allen and Robert Simmon, using USGS Landsat data. Path and time slices by CryoTrace.', 40, 741)
  const link = document.createElement('a')
  link.download = 'iceprint-columbia-' + year(cursor) + '.png'
  link.href = sheet.toDataURL('image/png')
  link.click()
}
