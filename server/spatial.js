import { server } from './data.js'

const scope = (point) =>
  point.instance == null ? (point.world ?? 'frostvale') : (point.world ?? 'frostvale') + '/' + point.instance
const empty = Object.freeze([])

// Index the coverage of observers, so each monster or visible object needs
// just one cell lookup. Callers still check the exact radius and line of sight.
// Insertion order preserves the winner of ties between equally distant targets.
export class SpatialIndex {
  constructor(size = server.cellSize) {
    if (!Number.isFinite(size) || size <= 0) throw new RangeError('Invalid cell size')
    this.size = size
    this.instances = new Map()
  }

  add(point, radius, value = point) {
    const instance = scope(point)
    let rows = this.instances.get(instance)
    if (!rows) this.instances.set(instance, (rows = new Map()))
    const left = Math.floor((point.x - radius) / this.size)
    const right = Math.floor((point.x + radius) / this.size)
    const bottom = Math.floor((point.z + radius) / this.size)
    for (let z = Math.floor((point.z - radius) / this.size); z <= bottom; z++) {
      let row = rows.get(z)
      if (!row) rows.set(z, (row = new Map()))
      for (let x = left; x <= right; x++) {
        let cell = row.get(x)
        if (!cell) row.set(x, (cell = []))
        cell.push(value)
      }
    }
  }

  at(point) {
    return (
      this.instances
        .get(scope(point))
        ?.get(Math.floor(point.z / this.size))
        ?.get(Math.floor(point.x / this.size)) ?? empty
    )
  }
}
