import { archive } from './archive.mjs'
import { WIDTH, HEIGHT, presets, transect, sampleRows, toHash, fromHash } from './transect.mjs'
import { saveImage } from './save.mjs'

const $ = id => document.getElementById(id)
const count = archive.length
const clamp = (value, max) => Math.max(0, Math.min(max, value))
const year = p => archive[p.row].year
const percent = n => (100 * n) + '%'
const plot = $('plot')
const map = $('map')
const canvas = $('strips')
const state = fromHash(location.hash) ?? {
  points: [...presets.main],
  cursor: { row: archive.findIndex(s => s.year === 2010), fraction: 0.44 },
  reference: null,
}
let preset = Object.keys(presets).find(key => String(presets[key]) === String(state.points))
let path, timer, frames, visibleRow
const distance = p => (path.km * p.fraction).toFixed(1) + ' km'
const describe = p => year(p) + ' · ' + distance(p)

async function loadScenes() {
  const buffer = document.createElement('canvas')
  buffer.width = WIDTH
  buffer.height = HEIGHT
  const context = buffer.getContext('2d', { willReadFrequently: true })
  let loaded = 0
  const progress = document.createTextNode('Loading Landsat scenes…')
  $('loading').replaceChildren(progress)
  return Promise.all(archive.map(async scene => {
    const image = new Image()
    image.src = 'scenes/' + scene.file
    await image.decode()
    if (image.naturalWidth !== WIDTH || image.naturalHeight !== HEIGHT) throw Error(scene.file)
    context.drawImage(image, 0, 0)
    progress.data = 'Loading Landsat scenes… ' + (++loaded) + ' / ' + count
    return { image, pixels: context.getImageData(0, 0, WIDTH, HEIGHT).data }
  }))
}

function position(element, x, y) {
  element.style.left = percent(x)
  element.style.top = percent(y)
}

function drawPath() {
  path = transect(state.points)
  const pixels = sampleRows(path, frames.map(f => f.pixels), canvas.width)
  canvas.getContext('2d').putImageData(new ImageData(pixels, canvas.width, count), 0, 0)
  $('length').textContent = '≈ ' + path.km.toFixed(1) + ' km'
  for (const id of ['line', 'shadow']) $(id).setAttribute('points', state.points.join(' '))
  state.points.forEach(([x, y], i) => position($('handles').children[i], x / WIDTH, y / HEIGHT))
  document.querySelectorAll('[data-path]').forEach(button => {
    button.setAttribute('aria-pressed', String(state.points) === String(presets[button.dataset.path]))
  })
  render()
}

function render() {
  const { cursor, reference } = state
  const { row, fraction } = cursor
  const [x, y] = path.at(fraction)
  if (visibleRow !== row) {
    $('scene').src = frames[row].image.src
    visibleRow = row
  }
  $('scene').alt = 'False-colour Landsat image of Columbia Glacier in ' + year(cursor)
  $('year').textContent = year(cursor)
  $('time').value = row
  $('time').setAttribute('aria-valuetext', year(cursor))
  position($('probe'), x / WIDTH, y / HEIGHT)
  position($('target'), fraction, (row + 0.5) / count)
  $('row').style.top = percent(row / count)
  $('row').style.height = percent(1 / count)
  $('column').style.left = percent(fraction)
  Array.from($('years').children).forEach((label, i) => {
    label.classList.toggle('active', i === row)
    label.hidden = i !== row && (i % 4 !== 0 || Math.abs(i - row) === 1)
  })
  $('reading').textContent = describe(cursor)
  $('pin').hidden = !reference
  $('mark').querySelector('span').textContent = reference ? 'Clear reference' : 'Pin reference'
  if (reference) {
    position($('pin'), reference.fraction, (reference.row + 0.5) / count)
    const delta = (fraction - reference.fraction) * path.km
    const shift = Math.abs(delta) < 0.05 ? 'Same position' :
      '≈ ' + Math.abs(delta).toFixed(1) + ' km toward ' + (delta > 0 ? 'B' : 'A')
    $('result').innerHTML = '<strong>' + shift + '</strong> from your pin (' + describe(reference) +
      ').<br>Estimated along the path. Move the cursor to compare.'
  } else {
    $('result').textContent = 'Pin the ice edge, then select the edge in another year to estimate how far it moved along your path.'
  }
}

function play(enabled) {
  clearInterval(timer)
  timer = null
  if (enabled) {
    timer = setInterval(() => {
      state.cursor.row = (state.cursor.row + 1) % count
      render()
    }, 800)
  }
  $('play').setAttribute('aria-label', enabled ? 'Pause' : 'Play through years')
  $('play').querySelector('path').setAttribute('d', enabled ? 'M6 5h4v14H6zM14 5h4v14h-4z' : 'M7 4v16l13-8Z')
}

function editPath(points) {
  play(false)
  $('notice').textContent = state.reference ? 'Path changed. Reference cleared.' : ''
  state.reference = null
  state.points = points
  drawPath()
}

function coordinates(event, element) {
  const rect = element.getBoundingClientRect()
  return [clamp((event.clientX - rect.left) / rect.width, 1), clamp((event.clientY - rect.top) / rect.height, 1)]
}

function drag(element, update) {
  element.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return
    element.setPointerCapture(event.pointerId)
    play(false)
    update(event, true)
  })
  element.addEventListener('pointermove', event => {
    if (element.hasPointerCapture(event.pointerId)) update(event, false)
  })
}

function addHandle(index) {
  const button = document.createElement('button')
  const letter = ['A', '', '', 'B'][index]
  if (letter) button.dataset.letter = letter
  button.setAttribute('aria-label', 'Move ' + (letter || 'bend ' + index) + ' with the arrow keys')
  $('handles').append(button)
  function move(x, y) {
    const points = [...state.points]
    points[index] = [clamp(Math.round(x), WIDTH - 1), clamp(Math.round(y), HEIGHT - 1)]
    if (points.some(([a, b], i) => i !== index && Math.hypot(a - points[index][0], b - points[index][1]) < 12)) return
    editPath(points)
  }
  let start
  drag(button, (event, down) => {
    // Preserve the grab offset so the point doesn't jump under a fingertip.
    const [u, v] = coordinates(event, map)
    const [x, y] = state.points[index]
    if (down) start = [x - u * WIDTH, y - v * HEIGHT]
    else move(u * WIDTH + start[0], v * HEIGHT + start[1])
  })
  button.onkeydown = event => {
    const delta = arrow(event)
    if (!delta) return
    const [x, y] = state.points[index]
    move(x + delta[0], y + delta[1])
  }
}

function arrow(event) {
  const vector = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key]
  if (!vector) return
  event.preventDefault()
  play(false)
  return vector.map(n => n * (event.shiftKey ? 5 : 1))
}

function connect() {
  state.points.forEach((_, index) => addHandle(index))
  archive.forEach(({ year }, i) => {
    const label = document.createElement('span')
    label.textContent = year
    label.style.top = percent((i + 0.5) / count)
    $('years').append(label)
  })
  $('time').max = count - 1
  $('time').oninput = event => {
    play(false)
    state.cursor.row = Number(event.target.value)
    render()
  }
  $('play').onclick = () => play(!timer)
  document.querySelectorAll('[data-path]').forEach(button => {
    button.onclick = () => {
      preset = button.dataset.path
      editPath([...presets[preset]])
    }
  })
  $('reset').onclick = () => editPath([...presets[preset ?? 'main']])
  map.onclick = event => {
    if (event.target.closest('button')) return
    play(false)
    const [u, v] = coordinates(event, map)
    state.cursor.fraction = path.nearest(u * WIDTH, v * HEIGHT)
    render()
  }
  drag(plot, event => {
    const [fraction, v] = coordinates(event, plot)
    state.cursor = { row: Math.min(count - 1, Math.floor(v * count)), fraction }
    render()
  })
  plot.onkeydown = event => {
    const delta = arrow(event)
    if (!delta) return
    const cursor = state.cursor
    cursor.row = clamp(cursor.row + delta[1], count - 1)
    cursor.fraction = clamp(cursor.fraction + delta[0] / 200, 1)
    render()
  }
  $('mark').onclick = () => {
    play(false)
    state.reference = state.reference ? null : { ...state.cursor }
    $('notice').textContent = ''
    render()
  }
  $('share').disabled = $('save').disabled = false
  $('share').onclick = async () => {
    play(false)
    const url = new URL(location.href)
    url.hash = toHash(state)
    history.replaceState(null, '', url)
    try {
      await navigator.clipboard.writeText(url.href)
      $('notice').textContent = 'Copied a link to this path, cursor and reference.'
      $('share').lastChild.textContent = 'Copied!'
      setTimeout(() => { $('share').lastChild.textContent = 'Copy link' }, 1800)
    } catch {
      $('notice').textContent = 'Copy the link from the address bar or select it here — ' + url.href
    }
  }
  $('save').onclick = () => {
    play(false)
    saveImage(state, path, frames[state.cursor.row].image, canvas)
  }
}

try {
  frames = await loadScenes()
  connect()
  drawPath()
  $('loading').hidden = true
  $('lab').hidden = false
} catch (error) {
  console.error(error)
  $('loading').textContent = 'Iceprint couldn’t load the complete archive. Reload to try again.'
}
