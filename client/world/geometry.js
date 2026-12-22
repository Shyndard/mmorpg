import * as T from 'three'
const colors = new Map()
const color = (c) => {
  if (typeof c === 'object') return c
  if (!colors.has(c)) colors.set(c, new T.Color(c))
  return colors.get(c)
}
export const tint = (c, k) => color(c).clone().multiplyScalar(k)
export const snow = 0xecf8ff,
  ice = 0x9abedc,
  beam = 0x623343,
  wood = 0xb65b39,
  gold = 0xf2ab4b,
  iron = 0x34425b,
  stone = 0x768098
const normalize = (v) => {
  const s = 1 / Math.hypot(...v)
  return v.map((x) => s * x)
}
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
export class Batch {
  constructor() {
    this.p = []
    this.c = []
    this.pose()
  }
  pose(x = 0, y = 0, z = 0, a = 0) {
    this.x = x
    this.y = y
    this.z = z
    this.s = Math.sin(a)
    this.co = Math.cos(a)
    return this
  }
  point([x, y, z]) {
    return [this.x + this.co * x + this.s * z, this.y + y, this.z + this.co * z - this.s * x]
  }
  tri(a, b, c, k, l = k, m = k) {
    this.p.push(...this.point(a), ...this.point(b), ...this.point(c))
    for (const v of [k, l, m]) {
      const { r, g, b } = color(v)
      this.c.push(r, g, b)
    }
  }
  quad(a, b, c, d, k) {
    this.tri(a, b, c, k)
    this.tri(c, d, a, k)
  }
  box(x, y, z, w, h, d, k) {
    this.beam([x, y - h / 2, z], [x, y + h / 2, z], w, d, k)
  }
  beam(a, b, w, d, k) {
    const up = normalize(b.map((v, i) => v - a[i]))
    const side = normalize(cross(up, Math.abs(up[2]) > 0.998 ? [1, 0, 0] : [0, 0, 1]))
    const front = cross(side, up)
    const ring = (p) =>
      [
        [-1, 1],
        [1, 1],
        [1, -1],
        [-1, -1],
      ].map(([u, v]) => p.map((x, i) => x + (side[i] * w * u + front[i] * d * v) * 0.5))
    const [A, B, C, D] = ring(a),
      [E, F, G, H] = ring(b)
    this.quad(D, C, B, A, k)
    this.quad(E, F, G, H, k)
    this.quad(A, B, F, E, k)
    this.quad(B, C, G, F, k)
    this.quad(C, D, H, G, k)
    this.quad(D, A, E, H, k)
  }
  tube(x, y, z, r, R, h, k, n = 8, scale = 1, lean = 0) {
    const ring = (radius, Y, X) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i * Math.PI * 2) / n
        return [X + radius * Math.sin(a), Y, z + radius * scale * Math.cos(a)]
      })
    const bottom = ring(r, y, x),
      top = ring(R, y + h, x + lean)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      if (r) this.tri(bottom[i], bottom[j], top[i], k)
      if (R) this.tri(top[i], bottom[j], top[j], k)
      if (i > 0 && i < n - 1) {
        if (R) this.tri(top[0], top[i], top[j], k)
        if (r) this.tri(bottom[0], bottom[j], bottom[i], k)
      }
    }
  }
  gem(x, y, z, r, h, k, n = 6, s = 1) {
    this.tube(x, y, z, r * 0.55, r, h * 0.68, k, n, s, 0.12 * r)
    this.tube(x + 0.12 * r, y + h * 0.68, z, r, 0, h * 0.32, k, n, s, 0.1 * r)
  }
  geometry() {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    geo.computeVertexNormals()
    this.p = []
    this.c = []
    return geo
  }
  mesh(scene, mat, shadow = true) {
    if (!this.p.length) return
    const object = new T.Mesh(this.geometry(), mat)
    object.castShadow = shadow
    object.receiveShadow = true
    scene.add(object)
    return object
  }
}
