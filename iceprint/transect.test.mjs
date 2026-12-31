import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { archive } from './archive.mjs'
import { presets, WIDTH, KM_PER_PIXEL, transect, sampleRows, toHash, fromHash } from './transect.mjs'

test('NASA plates are local, ordered, and retain gaps in the series', () => {
  assert.equal(archive.length, 29)
  assert.equal(archive[0].year, 1986)
  assert.equal(archive.at(-1).year, 2024)
  assert.ok(!archive.some(scene => scene.year === 2023))
  archive.forEach(({ file, year }, row) => {
    if (row) assert.ok(year > archive[row - 1].year)
    assert.ok(file.includes('_' + year))
    const jpeg = readFileSync(new URL('./scenes/' + file, import.meta.url))
    assert.equal(jpeg.readUInt16BE(), 0xffd8)
  })
})

test('distance is proportional to length, even across uneven segments', () => {
  const path = transect([[0, 0], [20, 0], [20, 62]])
  assert.equal(path.km, 5)
  assert.deepEqual(path.at(0.5), [20, 21])
  assert.deepEqual(path.at(1), [20, 62])
  assert.equal(path.nearest(30, 21), 0.5)
  assert.equal(path.nearest(-1, -5), 0)
  assert.equal(path.nearest(20, 99), 1)
})

test('repeated vertices are safe but a point alone is not a path', () => {
  const path = transect([[1, 2], [1, 2], [4, 6]])
  assert.equal(path.km, 5 * KM_PER_PIXEL)
  assert.throws(() => transect([[1, 1], [1, 1]]), RangeError)
})

test('two rows read the same locations on a right angle, without blending years', () => {
  const path = transect([[2, 0], [1, 0], [1, 1]])
  const frames = [10, 40].map(red => {
    const frame = new Uint8ClampedArray(WIDTH * 2 * 4)
    frame[2 * 4] = red
    frame[4] = red + 1
    frame[(WIDTH + 1) * 4] = red + 2
    return frame
  })
  assert.deepEqual([...sampleRows(path, frames, 3)].filter((_, i) => i % 4 === 0), [10, 11, 12, 40, 41, 42])
})

test('share links retain the custom path, years and reference', () => {
  const cursor = { row: 28, fraction: 0.8123 }
  for (const reference of [null, { row: 0, fraction: 0 }]) {
    const state = { points: [[10, 10], ...presets.west.slice(1)], cursor, reference }
    assert.deepEqual(fromHash(toHash(state)), state)
  }
})

test('invalid links fall back without sampling out of bounds', () => {
  const base = '#1,2,3,4,5,6,7,8,'
  for (const hash of ['', '#bad', base + '2023,0', base + '1986,10001', base + '1986,-1',
    base + '2024,1,1990,2', '#720,1,2,3,4,5,6,7,1986,1', '#0,0,0,0,0,0,0,0,1986,0']) {
    assert.equal(fromHash(hash), null)
  }
})
