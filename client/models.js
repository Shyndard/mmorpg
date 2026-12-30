// One colored vertex buffer per articulated part. Coordinates are in metres, +Z forward.
import * as T from 'three'
import gmLook from '../config/gm-look.json' with { type: 'json' }
import monsters from '../config/monsters.json' with { type: 'json' }
import raid from '../config/raid.json' with { type: 'json' }
import { items, rarity } from '../shared/items.js'
import cutting from '../config/woodcutting.json' with { type: 'json' }

const black = 0x1d1927,
  coal = 0x322535,
  navy = 0x203153,
  steel = 0x657da3,
  light = 0xb3d6e8,
  white = 0xfff8df,
  ice = 0x81edff,
  gem = 0x20aed8,
  gold = 0xffba39,
  shine = 0xffeb91,
  bronze = 0xad5a22,
  leather = 0x6a362d,
  strap = 0x964934,
  red = 0xd9373d
const mat = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.72 })
const alienMat = new T.MeshStandardMaterial({
  vertexColors: true,
  side: T.DoubleSide,
  roughness: 0.34,
  emissive: 0xd8ffe8,
  emissiveIntensity: 1.45,
  fog: false,
})
const cache = new Map()
const mix = (c, d, f) => new T.Color(c).lerp(new T.Color(d), f)
const v = ([x, y, z]) => new T.Vector3(x, y, z)
const pi = Math.PI
function part(parent, name, x = 0, y = 0, z = 0) {
  const b = new T.Group()
  b.name = name
  b.position.set(x, y, z)
  parent.add(b)
  return b
}
function paint(b, draw, material = mat) {
  const points = [],
    colors = []
  function tri(a, b, c, col) {
    points.push(...a, ...b, ...c)
    const { r, g, b: blue } = new T.Color(col)
    for (let i = 0; i < 3; i++) colors.push(r, g, blue)
  }
  function connect(a, b, c) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      tri(a[i], a[j], b[j], c)
      tri(a[i], b[j], b[i], c)
    }
  }
  // Loft through elliptical sections [y, radiusX, radiusZ, x, z, bandColor].
  function loft(col, rings, n = 10, phase = 0.5) {
    let last
    for (const [y, w, d = w, x = 0, z = 0, c = col] of rings) {
      const ring = Array.from({ length: n }, (_, i) => {
        const a = ((i + phase) * 2 * pi) / n
        return [x + w * Math.sin(a), y, z + d * Math.cos(a)]
      })
      if (last) connect(last, ring, c)
      else for (let j = 2; j < n; j++) tri(ring[0], ring[j], ring[j - 1], c)
      last = ring
    }
    for (let j = 2; j < n; j++) tri(last[0], last[j - 1], last[j], col)
  }
  function oval(c, x, y, z, w, h, d, n = 9) {
    loft(
      c,
      [
        [-1, 0.2],
        [-0.65, 0.78],
        [0, 1],
        [0.65, 0.78],
        [1, 0.2],
      ].map(([a, s]) => [y + a * h, w * s, d * s, x, z]),
      n,
    )
  }
  function rod(c, a, b, r, s = r, n = 7) {
    const dir = v(b).sub(v(a)).normalize()
    const vec = dir
      .clone()
      .cross(Math.abs(dir.y) > 0.9 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0))
      .normalize()
    const ortho = dir.clone().cross(vec)
    function circle(p, d) {
      return Array.from({ length: n }, (_, i) => {
        const angle = (i * 2 * pi) / n
        return v(p)
          .addScaledVector(vec, d * Math.cos(angle))
          .addScaledVector(ortho, d * Math.sin(angle))
          .toArray()
      })
    }
    const l = circle(a, r),
      u = circle(b, s)
    connect(l, u, c)
    for (let j = 2; j < n; j++) {
      tri(l[0], l[j], l[j - 1], c)
      tri(u[0], u[j - 1], u[j], c)
    }
  }
  function jewel(c, x, y, z, w, h, d) {
    const edge = [
      [x, y + h, z],
      [x - w, y, z],
      [x, y - h, z],
      [x + w, y, z],
    ]
    for (let i = 0; i < 4; i++) tri(edge[i], edge[(i + 1) % 4], [x, y, z + d], c)
  }
  draw({ tri, loft, oval, rod, jewel, connect })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  const mesh = new T.Mesh(g, material)
  mesh.castShadow = true
  b.add(mesh)
}
const sides = [-1, 1]
function harvestTools(arm) {
  const sickle = part(arm, 'sickle', -0.124, -0.628, 0.19)
  sickle.visible = false
  paint(sickle, ({ rod, tri }) => {
    rod(leather, [0, 0.18, 0], [0, -0.32, 0], 0.059, 0.043)
    for (const y of [0.18, -0.15, -0.28]) rod(gold, [0, y, 0], [0, y - 0.055, 0], 0.065)
    // Taper the curved steel spine and the inner bevel to a shared point.
    let last
    for (let j = 0; j <= 16; j++) {
      const t = j / 16,
        angle = t * pi * 1.12,
        width = (1 - t ** 2) * 0.071
      const edge = (x, radius) => [x, -0.31 - radius * Math.sin(angle), 0.31 - radius * Math.cos(angle)]
      const ring = [
        edge(0, 0.31 + width),
        edge(width * 0.48, 0.31),
        edge(0, 0.31 - width),
        edge(-width * 0.48, 0.31),
      ]
      if (last) {
        for (let k = 0; k < ring.length; k++) {
          const next = (k + 1) % ring.length,
            color = k === 1 || k === 2 ? white : light
          tri(last[k], last[next], ring[next], color)
          tri(last[k], ring[next], ring[k], color)
        }
      }
      last = ring
    }
  })
  const axe = part(arm, 'axe', -0.124, -0.628, 0.19)
  axe.visible = false
  paint(axe, ({ rod, loft, oval }) => {
    rod(strap, [0, 0.24, 0], [0, -0.81, 0], 0.057, 0.041)
    rod(leather, [0, 0.19, 0], [0, -0.16, 0], 0.065)
    for (const y of [0.19, -0.16, -0.51, -0.82]) rod(gold, [0, y, 0], [0, y - 0.045, 0], 0.067)
    // The blade flares towards the cutting edge, with a bright steel bevel.
    loft(
      steel,
      [
        [-0.88, 0.018, 0.055, 0, -0.27],
        [-0.82, 0.035, 0.132, 0, -0.19, white],
        [-0.76, 0.075, 0.242, 0, -0.085, light],
        [-0.6, 0.078, 0.214, 0, -0.068],
        [-0.54, 0.035, 0.125, 0, -0.18, light],
        [-0.49, 0.015, 0.054, 0, -0.27, white],
      ],
      8,
    )
    for (const side of sides) oval(gold, side * 0.078, -0.69, 0, 0.018, 0.044, 0.044)
  })
}

// One floating guide for every GM, independent of the underlying race, class and gear.
const luminous = new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide })
function gameMaster(root) {
  const { cloth, lining, trim, glow } = gmLook
  const body = part(root, 'body', 0, 0.91, 0)
  const head = part(body, 'head', 0, 1, 0)
  paint(head, ({ connect, tri, jewel }) => {
    // Sew the opening into a deep, swept hood. The face is recessed behind the bright piping.
    const loop = (width, height, z, lift = 0) =>
      Array.from({ length: 16 }, (_, i) => {
        const a = (i * pi) / 8
        const y = Math.cos(a)
        return [width * Math.sin(a) * (1 - 0.16 * y), lift + height * (y + (i === 0 ? 0.13 : 0)), z]
      })
    let last = loop(0.37, 0.335, 0.32)
    for (let i = 0; i < last.length; i++) tri(last[i], last[(i + 1) % last.length], [0, 0, 0.27], 0x02091b)
    for (const [w, h, z, y, color] of [
      [0.382, 0.36, 0.45, 0, lining],
      [0.412, 0.39, 0.46, 0, trim],
      [0.47, 0.443, 0.39, 0, cloth],
      [0.49, 0.46, 0.31, 0, lining],
      [0.528, 0.49, 0.18, 0, cloth],
      [0.515, 0.488, -0.13, 0.02, cloth],
      [0.39, 0.4, -0.365, 0.09, cloth],
      [0.18, 0.22, -0.51, 0.19, cloth],
      [0, 0, -0.71, 0.08, cloth],
    ]) {
      const ring = loop(w, h, z, y)
      connect(last, ring, color)
      last = ring
    }
    jewel(lining, 0, 0.41, 0.465, 0.096, 0.13, 0.025)
    jewel(trim, 0, 0.41, 0.493, 0.054, 0.085, 0.018)
  })
  paint(
    part(head, 'eyes'),
    ({ oval }) => {
      for (const i of sides) {
        oval(trim, 0.147 * i, -0.022, 0.336, 0.062, 0.121, 0.024)
        oval(glow, 0.147 * i, -0.02, 0.351, 0.039, 0.088, 0.02)
      }
    },
    luminous,
  )
  paint(body, ({ loft, tri }) => {
    loft(
      cloth,
      [
        [-0.38, 0.415, 0.33],
        [-0.33, 0.404, 0.323, 0, 0, trim],
        [0.12, 0.3, 0.245],
        [0.49, 0.437, 0.284],
        [0.64, 0.291, 0.239],
      ],
      12,
      0,
    )
    // Floating folds end in staggered points, clear of the ground.
    for (let i = 0; i < 12; i++) {
      const at = (j, y, r) => [Math.sin((j * pi) / 6) * r, y, Math.cos((j * pi) / 6) * r * 0.8]
      const tip = at(i + 0.5, i % 2 ? -0.59 : -0.71, 0.49)
      const l = at(i, -0.38, 0.415),
        r = at(i + 1, -0.38, 0.415)
      tri(l, r, tip, trim)
      tri(l, r, at(i + 0.5, tip[1] + 0.08, 0.5), lining)
    }
    loft(
      lining,
      [
        [0.395, 0.657, 0.35],
        [0.44, 0.665, 0.357, 0, 0, trim],
        [0.58, 0.549, 0.341, 0, 0, cloth],
        [0.633, 0.555, 0.354, 0, 0, glow],
        [0.71, 0.436, 0.328],
      ],
      12,
    )
  })
  paint(
    part(body, 'insignia'),
    ({ tri }) => {
      for (const s of sides) {
        const p = (x, y, depth = 0) => [s * x, y, s * (0.309 - y * 0.069 + depth)]
        function panel(w, top, bottom, depth, color) {
          const a = p(-w, top, depth),
            b = p(w, top, depth),
            c = p(w, bottom, depth),
            d = p(-w, bottom, depth)
          tri(a, b, c, color)
          tri(a, c, d, color)
          tri(c, d, p(0, bottom - 0.155, depth), color)
        }
        panel(0.304, 0.425, -0.214, 0, trim)
        panel(0.278, 0.425, -0.18, 0.004, lining)
      }
    },
    luminous,
  )
  for (const i of sides) {
    // Keep the riding and swimming joints even though the spirit has no feet.
    part(body, 'leg' + i, 0.16 * i)
    const arm = part(body, 'arm' + i, 0.428 * i, 0.45, 0)
    paint(arm, ({ loft, oval }) => {
      loft(cloth, [
        [-0.506, 0.192, 0.191, i * 0.116, 0.107],
        [-0.456, 0.188, 0.188, i * 0.107, 0.09, trim],
        [-0.384, 0.159, 0.166, i * 0.09, 0.063, lining],
        [-0.143, 0.122, 0.134, i * 0.048, 0],
        [0.026, 0.167, 0.167, 0, 0],
      ])
      oval(lining, i * 0.124, -0.628, 0.186, 0.108, 0.132, 0.121)
      oval(trim, i * 0.124, -0.591, 0.165, 0.117, 0.035, 0.112)
      oval(lining, i * 0.05, -0.652, 0.244, 0.051, 0.06, 0.057)
    })
    if (i === -1) harvestTools(arm)
  }
}

function hero(root, e) {
  const dwarf = e.race === 2,
    elf = e.race === 1,
    mage = e.job === 1,
    rogue = e.job === 2,
    priest = e.job === 3,
    robes = e.job === 1 || e.job === 3
  const cloth = priest ? mix(e.color || '#e6dfc7', 0xf4efe0, 0.42) : e.color || '#225cd8',
    dark = mix(cloth, black, 0.55),
    pale = mix(cloth, white, 0.24)
  const skin = dwarf ? 0xe99566 : elf ? 0xffcd9c : 0xedaa7a,
    hair = dwarf ? 0xc64b1d : elf ? 0xffdc92 : 0x803221
  const shadow = mix(hair, black, 0.44),
    tip = mix(hair, elf ? white : 0xff9f40, 0.33)
  const plate = robes ? (priest ? mix(cloth, 0xf7f1e2, 0.28) : cloth) : rogue ? leather : steel,
    trim = priest ? shine : rogue ? light : gold
  root.scale.set(dwarf ? 1.13 : elf ? 0.91 : 1, dwarf ? 0.8 : elf ? 1.075 : 1, 1)
  const body = part(root, 'body', 0, 0.76, 0)
  const head = part(body, 'head', 0, 0.995, 0)
  paint(part(head, 'eyes', 0, -0.035, 0), ({ oval }) => {
    for (const i of sides) {
      const u = i * 0.145
      oval(black, u, 0.003, 0.322, 0.088, 0.107, 0.041)
      oval(white, u, -0.006, 0.328, 0.084, 0.093, 0.041)
      oval(elf ? 0x0b796d : 0x225580, i * 0.134, -0.001, 0.351, 0.061, 0.084, 0.03)
      oval(black, i * 0.134, 0.013, 0.369, 0.047, 0.07, 0.021)
      oval(white, i * 0.134 - 0.016, 0.046, 0.39, 0.021, 0.022, 0.009, 6)
    }
  })
  paint(head, ({ loft, oval, rod, jewel }) => {
    loft(
      skin,
      [
        [-0.325, 0.135, 0.17, 0, 0.03],
        [-0.23, 0.292, 0.285, 0, 0.04],
        [-0.105, 0.365, 0.343, 0, 0.018],
        [0.109, 0.361, 0.336],
        [0.26, 0.295, 0.25],
        [0.33, 0.16, 0.17],
      ],
      12,
    )
    oval(shadow, 0, 0.086, -0.073, 0.393, mage ? 0.23 : 0.328, mage ? 0.281 : 0.35, 12)
    for (const i of sides) {
      if (!rogue || elf) oval(skin, 0.355 * i, -0.041, -0.015, 0.082, 0.103, 0.071)
      if (elf) {
        rod(skin, [0.34 * i, -0.064, 0], [0.645 * i, 0.164, -0.102], 0.119, 0.002)
        rod(0xe18260, [0.367 * i, -0.058, 0.061], [0.575 * i, 0.115, -0.047], 0.064, 0.001)
        oval(gold, 0.432 * i, -0.082, 0.04, 0.031, 0.048, 0.036)
        jewel(ice, 0.431 * i, -0.142, 0.052, 0.03, 0.063, 0.029)
      }
      oval(0xee886a, i * 0.233, -0.133, 0.263, 0.063, 0.025, 0.018)
      rod(shadow, [i * 0.045, 0.066, 0.358], [i * 0.234, 0.119, 0.306], 0.028, 0.037)
      rod(shadow, [i * 0.234, 0.119, 0.306], [i * 0.296, 0.104, 0.25], 0.037, 0.001)
      if (!dwarf) rod(leather, [0, -0.214, 0.319], [i * 0.072, -0.194, 0.32], 0.009, 0.006, 5)
      // Tapered layered sideburns and swept fringe.
      if (!rogue)
        loft(
          hair,
          [
            [-0.13, 0.009, 0.012, 0.327 * i, 0.165],
            [0.16, 0.093, 0.12, 0.324 * i, 0.123],
            [0.29, 0.125, 0.12, 0.23 * i, 0.099],
          ],
          7,
        )
      if (!rogue) {
        for (let j = 0; j < 4; j++) {
          const a = j * 0.54
          const x = Math.cos(a) * i,
            z = -Math.sin(a)
          loft(
            j % 2 ? shadow : hair,
            [
              [elf ? -0.51 : -0.24 + 0.025 * j, 0.007, 0.007, 0.43 * x, z * 0.42],
              [0.082, 0.104, 0.142, 0.332 * x, z * 0.33],
              [0.27, 0.125, 0.148, 0.23 * x, z * 0.24],
            ],
            7,
          )
        }
      }
    }
    if (!rogue && !e.gear?.head) {
      oval(hair, 0, mage ? 0.193 : 0.246, -0.031, 0.422, mage ? 0.124 : 0.196, 0.39, 11)
      for (let j = -2; j <= 2; j++) {
        const x = j * 0.124,
          z = 0.327 - x * x * 1.6
        loft(
          j % 2 ? hair : tip,
          [
            [0.094 + Math.abs(j) * 0.032, 0.005, 0.006, x + 0.068, z + 0.044],
            [mage ? 0.209 : 0.258, 0.13, 0.109, x, z],
            [mage ? 0.258 : 0.386, 0.134, 0.122, x - 0.082, z - 0.112],
            [mage ? 0.317 : 0.458 + 0.03 * Math.cos(j), 0.01, 0.012, x - 0.18, z - 0.24],
          ],
          7,
        )
      }
    } else if (rogue && !e.gear?.head) {
      loft(
        dark,
        [
          [-0.306, 0.347, 0.326, 0, -0.081],
          [0.1, 0.475, 0.436, 0, -0.1],
          [0.21, 0.474, 0.421, 0, -0.076],
          [0.39, 0.394, 0.402, 0, -0.056],
          [0.53, 0.1, 0.132, 0, -0.186],
          [0.535, 0.021, 0.016, 0, -0.324],
        ],
        10,
      )
      for (const i of sides) {
        rod(cloth, [i * 0.334, -0.26, 0.16], [i * 0.326, 0.23, 0.186], 0.098, 0.124)
        rod(cloth, [i * 0.326, 0.23, 0.186], [0, 0.36, 0.25], 0.125, 0.134)
        rod(trim, [i * 0.33, 0.163, 0.288], [0, 0.272, 0.375], 0.017)
      }
      jewel(gold, 0, 0.28, 0.388, 0.058, 0.096, 0.036)
      loft(
        dark,
        [
          [-0.334, 0.231, 0.248, 0, 0.087],
          [-0.178, 0.354, 0.337, 0, 0.06],
          [-0.134, 0.344, 0.339, 0, 0.061, cloth],
        ],
        12,
      )
    }
    oval(
      dwarf ? 0xeb8053 : skin,
      0,
      -0.127,
      0.356,
      dwarf ? 0.105 : 0.041,
      dwarf ? 0.079 : 0.045,
      dwarf ? 0.093 : 0.042,
    )
    if (dwarf) {
      loft(
        shadow,
        [
          [-0.64, 0.06, 0.052, 0, 0.384],
          [-0.411, 0.318, 0.208, 0, 0.261],
          [-0.141, 0.387, 0.2, 0, 0.124],
        ],
        9,
      )
      for (let j = -2; j <= 2; j++) {
        const z = 0.412 - 0.03 * j * j,
          x = j * 0.135
        loft(
          j % 2 ? tip : hair,
          [
            [-0.685 + 0.055 * Math.abs(j), 0.006, 0.006, x * 0.72, z + 0.05],
            [-0.486, 0.091, 0.088, x * 0.81, z],
            [-0.295, 0.131, 0.118, x, z],
            [-0.157, 0.112, 0.094, x, 0.283 - 0.022 * j * j],
          ],
          7,
        )
        if (j % 2) rod(gold, [x * 0.79, -0.528, z], [x * 0.86, -0.459, z], 0.085, 0.102)
      }
      for (const i of sides) {
        rod(tip, [i * 0.028, -0.203, 0.387], [i * 0.224, -0.25, 0.354], 0.075, 0.094)
        rod(tip, [i * 0.224, -0.25, 0.354], [i * 0.397, -0.163, 0.23], 0.094, 0.002)
      }
    }
    if (mage && !e.gear?.head) {
      loft(
        cloth,
        [
          [0.19, 0.67, 0.59],
          [0.254, 0.684, 0.601, 0, 0, gold],
          [0.328, 0.43, 0.392],
          [0.41, 0.4, 0.358, 0, 0, leather],
          [0.438, 0.38, 0.35, 0, 0, gold],
          [0.711, 0.231, 0.225, -0.021, -0.11],
          [0.82, 0.149, 0.12, 0.133, -0.183],
          [0.681, 0.018, 0.02, 0.428, -0.172],
        ],
        12,
      )
      jewel(shine, 0, 0.346, 0.414, 0.111, 0.166, 0.049)
      jewel(gem, 0, 0.346, 0.469, 0.067, 0.102, 0.034)
      oval(gold, 0.419, 0.672, -0.171, 0.054, 0.072, 0.054)
    }
    if (e.kind === 'guard') {
      loft(steel, [
        [0.09, 0.44, 0.43],
        [0.16, 0.47, 0.45, 0, 0, gold],
        [0.36, 0.41, 0.4],
        [0.52, 0.26, 0.25],
        [0.56, 0.1, 0.1],
      ])
      rod(gold, [0, 0.1, 0.42], [0, 0.51, 0.23], 0.04)
      loft(red, [
        [0.49, 0.06, 0.08],
        [0.72, 0.1, 0.26, 0, -0.1],
        [0.8, 0.07, 0.22, 0, -0.25],
        [0.74, 0.01, 0.01, 0, -0.62],
      ])
    }
    if (priest) {
      loft(
        gold,
        [
          [0.2, 0.392, 0.372],
          [0.248, 0.408, 0.388, 0, 0, shine],
          [0.292, 0.368, 0.348],
        ],
        12,
      )
      jewel(shine, 0, 0.268, 0.392, 0.078, 0.096, 0.042)
      jewel(0xfff6d0, 0, 0.268, 0.432, 0.042, 0.052, 0.026)
      for (const i of sides) {
        rod(gold, [0, 0.268, 0.4], [i * 0.13, 0.34, 0.34], 0.013, 0.004)
        rod(gold, [0, 0.268, 0.4], [i * 0.08, 0.18, 0.39], 0.011, 0.003)
      }
    }
  })
  paint(body, ({ loft, oval, rod, jewel }) => {
    loft(dark, [
      [-0.121, 0.31, 0.217],
      [0.165, 0.234, 0.165],
      [0.441, 0.345, 0.21],
      [0.575, 0.28, 0.203],
      [0.654, 0.146, 0.13],
    ])
    loft(
      plate,
      [
        [0.193, 0.25, 0.176],
        [0.314, 0.311, 0.216],
        [0.504, 0.364, 0.24],
        [0.577, 0.295, 0.214],
      ],
      9,
      0,
    )
    loft(cloth, [
      [robes ? -0.581 : -0.185, robes ? 0.429 : 0.362, robes ? 0.32 : 0.257],
      [robes ? -0.527 : -0.13, robes ? 0.417 : 0.35, robes ? 0.309 : 0.243, 0, 0, trim],
      [0.123, 0.266, 0.192],
    ])
    for (const i of sides) {
      rod(trim, [0, 0.28, 0.236], [i * 0.296, 0.488, 0.128], 0.026)
      rod(bronze, [i * 0.036, 0.018, 0.202], [i * 0.175, 0.013, 0.16], 0.022)
    }
    jewel(gold, 0, 0.39, 0.247, 0.084, 0.143, 0.031)
    jewel(cloth, 0, 0.398, 0.283, 0.049, 0.093, 0.026)
    loft(leather, [
      [0.041, 0.304, 0.215],
      [0.071, 0.304, 0.215, 0, 0, bronze],
      [0.17, 0.282, 0.198],
      [0.19, 0.28, 0.198, 0, 0, bronze],
    ])
    jewel(gold, 0, 0.116, 0.216, 0.119, 0.107, 0.035)
    jewel(coal, 0, 0.116, 0.252, 0.069, 0.061, 0.016)
    if (robes) {
      for (const i of sides) {
        rod(trim, [i * 0.062, -0.57, 0.304], [i * 0.047, 0.019, 0.212], 0.009)
        jewel(shine, 0.18 * i, -0.41, 0.264, 0.039, 0.079, 0.014)
      }
      jewel(shine, 0, -0.35, 0.298, 0.045, 0.099, 0.022)
    }
    if (priest) {
      jewel(shine, 0, 0.22, 0.3, 0.07, 0.09, 0.028)
      jewel(0xfff6d0, 0, 0.22, 0.332, 0.038, 0.048, 0.018)
      for (const i of sides) rod(gold, [0, 0.22, 0.3], [i * 0.11, 0.3, 0.27], 0.012, 0.004)
    }
    oval(leather, 0.273, 0.046, 0.09, 0.104, 0.115, 0.118)
    oval(gold, 0.277, 0.057, 0.206, 0.026, 0.026, 0.018)
    loft(cloth, [
      [0.484, 0.286, 0.24, 0, 0.052],
      [0.565, 0.374, 0.28, 0, 0.039],
      [0.644, 0.337, 0.256, 0, 0.024, pale],
      [0.685, 0.303, 0.262],
    ])
    oval(gold, -0.226, 0.55, 0.238, 0.082, 0.083, 0.035)
    jewel(ice, -0.226, 0.551, 0.281, 0.044, 0.059, 0.022)
  })
  paint(part(body, 'cape', 0, 0.566, -0.13), ({ tri, jewel }) => {
    const row = (t, j) => [
      j * (0.067 + t * 0.051),
      -t * (robes ? 1.19 : 1.04) + Math.abs(j) * 0.018 * t,
      -0.13 - 0.306 * t * t - 0.046 * (j % 2 === 0 ? 0 : 1) + j * j * 0.008,
    ]
    for (let j = -4; j < 4; j++) {
      const l = [j * 0.054, 0.008, 0.092],
        r = [(j + 1) * 0.054, 0.008, 0.092]
      tri(l, r, row(0, j), dark)
      tri(row(0, j), r, row(0, j + 1), dark)
    }
    for (let k = 0; k < 4; k++) {
      const y = [0, 0.48, 0.903, 0.96, 1]
      for (let j = -4; j < 4; j++) {
        const a = row(y[k], j),
          b = row(y[k], j + 1),
          c = row(y[k + 1], j + 1),
          d = row(y[k + 1], j)
        const col = k === 2 || j === -4 || j === 3 ? trim : j % 2 === 0 ? cloth : mix(cloth, dark, 0.31)
        tri(a, b, c, col)
        tri(a, c, d, col)
      }
    }
    // Sew the crest into the folds, just above the woven surface.
    function badge(col, w, h, depth) {
      function p(x, y) {
        const t = -y / (robes ? 1.19 : 1.04)
        return [x, y, -0.185 - 0.306 * t * t - depth]
      }
      const top = p(0, -0.47 + h),
        bottom = p(0, -0.47 - h),
        center = p(0, -0.47)
      for (const i of sides) {
        const edge = p(w * i, -0.47)
        tri(center, edge, top, col)
        tri(center, bottom, edge, col)
      }
    }
    badge(trim, 0.172, 0.34, 0.018)
    badge(dark, 0.123, 0.241, 0.042)
    badge(shine, 0.054, 0.126, 0.06)
  })
  for (const i of sides) {
    const leg = part(body, 'leg' + i, 0.159 * i, 0, 0)
    paint(leg, ({ loft, oval, rod, jewel }) => {
      loft(navy, [
        [-0.596, 0.102],
        [-0.317, 0.115],
        [-0.06, 0.096],
        [0.05, 0.091],
      ])
      loft(robes ? cloth : leather, [
        [-0.759, 0.147, 0.219, 0, 0.061],
        [-0.697, 0.147, 0.228, 0, 0.065, coal],
        [-0.624, 0.14, 0.212, 0, 0.061, leather],
        [-0.555, 0.113, 0.126],
        [-0.352, 0.135, 0.137],
        [-0.308, 0.159, 0.149, 0, 0, robes ? cloth : trim],
      ])
      if (!robes)
        loft(plate, [
          [-0.58, 0.119, 0.115, 0, 0.021],
          [-0.428, 0.156, 0.148, 0, 0.031],
          [-0.378, 0.129, 0.143, 0, 0.033],
        ])
      if (!robes) {
        oval(trim, 0, -0.399, 0.175, 0.038, 0.045, 0.02)
        rod(bronze, [-0.09, -0.595, 0.189], [0.09, -0.595, 0.189], 0.021)
        jewel(trim, 0, -0.597, 0.207, 0.04, 0.031, 0.011)
      }
    })
    const arm = part(body, 'arm' + i, 0.382 * i, 0.496, 0)
    paint(arm, ({ loft, oval, rod, jewel }) => {
      rod(dark, [0, 0, 0], [i * 0.079, -0.34, 0.018], 0.135, 0.098)
      rod(leather, [i * 0.079, -0.34, 0.018], [i * 0.124, -0.562, 0.155], 0.096, 0.09)
      rod(plate, [i * 0.079, -0.299, 0.021], [i * 0.124, -0.533, 0.134], 0.144, 0.103)
      rod(trim, [i * 0.079, -0.311, 0.018], [i * 0.089, -0.354, 0.04], 0.15, 0.146)
      rod(trim, [i * 0.124, -0.534, 0.134], [i * 0.125, -0.567, 0.155], 0.111, 0.108)
      oval(coal, i * 0.124, -0.628, 0.186, 0.121, 0.133, 0.123)
      oval(leather, i * 0.045, -0.608, 0.243, 0.058, 0.065, 0.063)
      const w = robes || rogue ? 0.176 : 0.223
      loft(
        plate,
        [
          [-0.157, w * 0.94, w, 0, 0],
          [-0.113, w * 1.06, w, 0, 0, bronze],
          [-0.061, w * 1.07, w * 1.02, 0, 0, trim],
          [0.09, w * 0.91, w * 0.94],
          [0.164, w * 0.54, w * 0.63],
          [0.18, w * 0.42, w * 0.48, 0, 0, trim],
        ],
        9,
        0,
      )
      for (const j of sides) oval(trim, j * 0.106, 0.015, w * 0.759, 0.024, 0.024, 0.024, 6)
      jewel(gold, 0, 0.021, w, 0.081, 0.099, 0.042)
      jewel(cloth, 0, 0.021, w + 0.046, 0.049, 0.064, 0.023)
    })
    if (i === -1) harvestTools(arm)
    if (i === 1 && e.kind === 'guard') {
      paint(part(arm, 'shield', 0.17, -0.43, 0.32), ({ oval, jewel }) => {
        oval(gold, 0, 0, 0, 0.42, 0.49, 0.095)
        oval(navy, 0, 0, 0.028, 0.38, 0.45, 0.092)
        jewel(gold, 0, 0, 0.12, 0.16, 0.39, 0.055)
        jewel(ice, 0, 0, 0.17, 0.26, 0.1, 0.048)
      })
    }
    if (i === 1 && !rogue) continue
    const weapon = part(arm, 'weapon' + i, i * 0.124, -0.628, 0.19)
    weapon.rotation.set(
      mage ? 0.12 : rogue ? 0.66 : 0.51,
      -0.28,
      mage ? 0.327 : -i * (rogue ? 2.16 : 0.91),
      'ZXY',
    )
    paint(weapon, ({ loft, rod, oval, jewel, tri }) => {
      rod(leather, [0, mage ? -0.568 : -0.226, 0], [0, mage ? 1.081 : priest ? 0.46 : 0.222, 0], 0.044)
      for (const h of [mage ? -0.547 : -0.227, mage ? 0.94 : priest ? 0.4 : 0.18])
        oval(gold, 0, h, 0, 0.069, 0.074, 0.069)
      if (mage) {
        loft(bronze, [
          [0.961, 0.067],
          [1.14, 0.11],
          [1.21, 0.163, 0.163, 0, 0, gold],
        ])
        for (const j of sides) {
          rod(gold, [0, 1.161, 0], [j * 0.222, 1.341, 0], 0.067, 0.041)
          rod(shine, [j * 0.222, 1.341, 0], [j * 0.19, 1.565, 0], 0.041, 0.003)
        }
        loft(
          ice,
          [
            [1.203, 0.004],
            [1.407, 0.145, 0.145, 0, 0, gem],
            [1.691, 0.004],
          ],
          6,
        )
      } else if (priest) {
        loft(gold, [
          [0.42, 0.07],
          [0.5, 0.13, 0.13, 0, 0, shine],
          [0.62, 0.11],
        ])
        for (const j of sides) {
          rod(gold, [0, 0.52, 0], [j * 0.16, 0.52, 0], 0.045, 0.03)
          rod(shine, [j * 0.16, 0.52, 0], [j * 0.2, 0.52, 0], 0.03, 0.008)
        }
        jewel(0xfff6d0, 0, 0.52, 0.12, 0.05, 0.05, 0.03)
      } else {
        for (const j of sides) {
          rod(gold, [0, 0.192, 0], [j * 0.226, 0.24, 0], 0.078, 0.041)
          rod(shine, [j * 0.226, 0.24, 0], [j * 0.261, 0.322, 0], 0.043, 0.004)
          const axis = [0, 0.209, j * 0.058],
            high = [0, rogue ? 0.623 : 1.164, j * 0.047],
            p = [0, rogue ? 0.795 : 1.437, 0]
          for (const k of sides) {
            const left = [k * (rogue ? 0.064 : 0.098), 0.265, 0],
              right = [k * (rogue ? 0.075 : 0.125), rogue ? 0.586 : 1.106, 0]
            const tint = k === j ? white : light
            tri(left, right, axis, tint)
            tri(axis, right, high, tint)
            tri(right, high, p, tint)
          }
          jewel(gold, 0, 0.252, j * 0.065, 0.114, 0.166, j * 0.032)
          jewel(gem, 0, 0.252, j * 0.104, 0.072, 0.091, j * 0.024)
          if (!rogue) jewel(steel, 0, 0.62, j * 0.06, 0.047, 0.253, j * 0.01)
        }
      }
    })
  }
}
function octopus(root, pet, royal = false) {
  const body = part(root, 'body', 0, pet ? 0.57 : 0.54, 0)
  const head = part(body, 'head', 0, 0.07, 0.02)
  const skin = royal ? 0x8051b9 : 0xe6577d
  const blush = royal ? 0x4a2d78 : 0xab2b62
  paint(head, ({ oval, rod }) => {
    oval(skin, 0, 0, 0, 0.325, 0.313, 0.3, 12)
    oval(0xffa080, 0, -0.09, 0.16, 0.21, 0.16, 0.14)
    for (const s of sides) {
      oval(white, s * 0.126, 0.008, 0.26, 0.096, 0.115, 0.053)
      oval(black, s * 0.126, 0.005, 0.298, 0.062, 0.083, 0.03)
      oval(white, s * 0.14, 0.04, 0.324, 0.024, 0.03, 0.012)
      oval(blush, s * 0.225, -0.074, 0.215, 0.041, 0.021, 0.017)
      if (!pet) rod(blush, [s * 0.028, 0.067, 0.304], [s * 0.226, 0.15, 0.228], 0.032, 0.016)
    }
    oval(blush, 0, -0.115, 0.3, 0.06, 0.053, 0.046)
    oval(black, 0, -0.115, 0.341, 0.033, 0.032, 0.009)
    if (royal)
      for (let i = 0; i < 8; i++) {
        const a = (i * pi) / 4
        rod(
          gold,
          [0.19 * Math.sin(a), 0.23, 0.19 * Math.cos(a)],
          [0.25 * Math.sin(a), 0.4, 0.25 * Math.cos(a)],
          0.087,
          0.012,
        )
      }
  })
  for (let i = 0; i < 8; i++) {
    const a = (pi * i) / 4
    const base = part(body, 'limb' + i, 0.12 * Math.sin(a), -0.1, 0.12 * Math.cos(a))
    base.rotation.y = a
    const reach = pet ? 0.24 : 0.57
    paint(base, ({ rod, oval }) => {
      rod(skin, [0, 0, 0], [0, -0.17, reach * 0.5], 0.1, 0.075)
      rod(skin, [0, -0.17, reach * 0.5], [0, -0.18, reach], 0.077, 0.045)
      rod(skin, [0, -0.18, reach], [0, -0.075, reach * 1.12], 0.048, 0.012)
      for (let j = 0; j < 3; j++) oval(0xffcb95, 0, -0.24, reach * (0.52 + j * 0.17), 0.03, 0.019, 0.03)
    })
  }
  for (const s of sides) {
    part(body, 'leg' + s, 0, 0, 0)
    part(body, 'arm' + s, 0, 0, 0)
  }
  if (!pet) {
    if (royal) root.scale.setScalar(1.48)
    return
  }
  const bowl = part(body, 'bowl', 0, 0, 0)
  const liquid = part(bowl, 'liquid', 0, 0, 0)
  const surface = 0.335,
    radius = 0.505
  const glass = new T.MeshPhongMaterial({
    color: 0xb9f9ff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    shininess: 100,
  })
  const water = new T.MeshBasicMaterial({
    color: 0x10c9ff,
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    side: T.DoubleSide,
  })
  const start = Math.acos(surface / radius)
  liquid.add(new T.Mesh(new T.SphereGeometry(radius, 28, 18, 0, 2 * pi, start, pi - start), water))
  const disk = new T.Mesh(new T.CircleGeometry(Math.sqrt(radius ** 2 - surface ** 2), 28), water)
  disk.rotation.x = -pi / 2
  disk.position.y = surface
  liquid.add(disk)
  bowl.add(new T.Mesh(new T.SphereGeometry(0.52, 28, 18), glass))
  paint(bowl, ({ oval }) => {
    for (const s of sides) {
      oval(white, s * 0.28, 0.316, s * 0.302, 0.077, 0.039, 0.05)
      oval(white, s * 0.366, 0.244, s * 0.262, 0.031, 0.033, 0.028)
    }
  })
  for (let i = 0; i < 5; i++) {
    const bubble = part(liquid, 'bubble' + i, 0, 0, 0)
    paint(bubble, ({ oval }) => oval(0xcbffff, 0, 0, 0, 0.027, 0.027, 0.027, 6))
  }
}

function aquatic(root, type) {
  if (type !== 5) return octopus(root, false, type === 7)
  const fur = 0x6eb7d8,
    belly = 0xe8f7ff
  const body = part(root, 'body', 0, 0.28, 0)
  const head = part(body, 'head', 0, 0.04, 0.38)
  paint(body, ({ oval, rod }) => {
    oval(fur, 0, 0, 0, 0.22, 0.18, 0.52)
    oval(belly, 0, -0.04, 0.04, 0.16, 0.12, 0.4)
    rod(fur, [0, 0.02, -0.42], [0, 0.08, -0.78], 0.08, 0.01)
    rod(0x3d7ea0, [0, 0.16, 0.02], [0, 0.38, -0.08], 0.04, 0.01)
  })
  paint(head, ({ oval }) => {
    oval(fur, 0, 0, 0, 0.16, 0.14, 0.18)
    for (const i of sides) {
      oval(black, i * 0.08, 0.04, 0.12, 0.045, 0.05, 0.03)
      oval(white, i * 0.08, 0.04, 0.14, 0.03, 0.034, 0.02)
    }
  })
  for (const i of sides) {
    part(body, 'leg' + i, i * 0.12, 0, 0)
    part(body, 'arm' + i, i * 0.18, 0.04, 0.08)
  }
}
function petModel(root, e) {
  if (e.type === 'octopus' || !e.type) return octopus(root, true)
  const type = e.type === 'vesper' ? 4 : Number(String(e.type).replace('boss', '')) || 0
  creature(root, type)
  root.scale.setScalar(e.type === 'vesper' ? 0.55 : 0.68)
}
function stationModel(root, e) {
  const body = part(root, 'body', 0, 0.55, 0)
  part(body, 'head', 0, 0.4, 0)
  const wood = 0xb65b39,
    iron = 0x34425b,
    fire = 0xff7a32
  paint(body, ({ loft, rod }) => {
    if (e.trade === 'farm') {
      loft(0x8a5a3a, [
        [-0.5, 0.7, 0.55],
        [0.1, 0.78, 0.6],
        [0.55, 0.5, 0.42],
      ])
      rod(fire, [0, 0.05, 0.42], [0, 0.28, 0.42], 0.16, 0.08)
    } else if (e.trade === 'mine') {
      rod(iron, [-0.55, -0.5, 0], [0.55, -0.5, 0], 0.12)
      loft(iron, [
        [-0.42, 0.42, 0.28],
        [-0.18, 0.5, 0.32],
        [0.08, 0.22, 0.18],
      ])
    } else if (e.trade === 'fish') {
      // Timber jetty with rope lashings, a rack of silver fish and a bait tub.
      for (let i = -3; i <= 3; i++)
        rod(i % 2 ? wood : strap, [i * 0.29, -0.39, -0.56], [i * 0.29, -0.39, 0.56], 0.16, 0.16, 8)
      for (const i of sides) {
        rod(leather, [i * 0.86, -0.55, -0.37], [i * 0.86, 1.03, -0.37], 0.095)
        for (const y of [0.64, 0.74, 0.85]) rod(gold, [i * 0.86, y, -0.37], [i * 0.86, y + 0.07, -0.37], 0.11)
      }
      rod(wood, [-1, 0.78, -0.37], [1, 0.78, -0.37], 0.072)
      for (const x of [-0.55, -0.16, 0.24, 0.56]) {
        rod(shine, [x, 0.78, -0.37], [x, 0.54, -0.31], 0.012)
        rod(light, [x, 0.56, -0.31], [x, 0.25, -0.31], 0.04, 0.12)
        rod(steel, [x, 0.25, -0.31], [x, 0.08, -0.31], 0.12, 0.03)
        for (const i of sides) rod(ice, [x, 0.55, -0.31], [x + i * 0.09, 0.66, -0.31], 0.045, 0.015)
      }
      loft(wood, [
        [-0.26, 0.21, 0.21, -0.52, 0.18],
        [0.08, 0.25, 0.25, -0.52, 0.18],
        [0.14, 0.26, 0.26, -0.52, 0.18, gold],
        [0.14, 0.21, 0.21, -0.52, 0.18, navy],
      ])
    } else {
      loft(wood, [
        [-0.5, 0.85, 0.42],
        [-0.28, 0.9, 0.46],
        [-0.18, 0.9, 0.46],
      ])
      rod(0x623343, [-0.7, -0.5, 0.28], [-0.7, -0.18, 0.28], 0.06)
      rod(0x623343, [0.7, -0.5, 0.28], [0.7, -0.18, 0.28], 0.06)
    }
  })
  for (const i of sides) {
    part(body, 'leg' + i, i * 0.2, 0, 0)
    part(body, 'arm' + i, i * 0.3, 0.1, 0)
  }
}
function wildBeast(root, { shape, tint }) {
  const stag = shape === 'stag',
    ram = shape === 'ram',
    beetle = shape === 'beetle',
    bat = shape === 'bat'
  const four = stag || ram
  const fur = stag ? mix(tint, ice, 0.44) : ram ? 0xddd4bd : beetle ? navy : bat ? 0x493663 : white
  const base = four ? 0.86 : bat ? 1.38 : 0.43
  const body = part(root, 'body', 0, base, 0)
  const head = part(
    body,
    'head',
    0,
    stag ? 0.68 : ram ? 0.26 : beetle ? 0.08 : 0.33,
    four ? 0.65 : beetle ? 0.39 : 0.13,
  )
  paint(body, ({ rod, oval, jewel }) => {
    oval(fur, 0, 0, 0, ram ? 0.49 : 0.34, ram ? 0.45 : 0.31, four ? 0.7 : 0.42)
    if (four) rod(fur, [0, 0, 0.37], [0, stag ? 0.65 : 0.26, 0.65], 0.3, 0.19)
    if (beetle) {
      for (const s of sides) {
        oval(tint, s * 0.19, 0.14, -0.09, 0.2, 0.29, 0.49)
        for (let i = 0; i < 3; i++) jewel(shine, s * 0.25, 0.35, -0.38 + 0.21 * i, 0.07, 0.09, 0.08)
        rod(black, [s * 0.22, 0, 0], [s * 0.53, -0.38, -0.05], 0.055, 0.023)
      }
    } else {
      oval(white, 0, 0.04, -(four ? 0.67 : 0.39), 0.13, 0.14, 0.15)
      oval(mix(tint, white, 0.5), 0, 0, 0.27, 0.24, 0.27, 0.17)
    }
  })
  paint(head, ({ oval, rod, jewel }) => {
    oval(fur, 0, 0, 0, 0.33, 0.31, 0.29)
    oval(ram ? coal : fur, 0, -0.09, 0.22, 0.19, 0.13, 0.18)
    oval(black, 0, -0.04, 0.385, 0.062, 0.043, 0.042)
    for (const s of sides) {
      oval(beetle ? shine : navy, s * 0.145, 0.045, 0.249, 0.061, 0.085, 0.046)
      oval(white, s * 0.145, 0.078, 0.289, 0.021, 0.026, 0.014)
      if (stag) {
        rod(tint, [s * 0.12, 0.16, 0], [s * 0.44, 0.62, 0], 0.09, 0.05)
        for (let i = 0; i < 3; i++)
          rod(
            shine,
            [s * (0.23 + i * 0.1), 0.3 + i * 0.14, 0],
            [s * (0.24 + i * 0.2), 0.62 + i * 0.13, -0.09],
            0.045,
            0.008,
          )
      } else if (ram) {
        for (let j = 0; j < 10; j++) {
          const arc = (k) => [
            s * (0.28 + k * 0.023),
            0.04 + Math.cos(k * 0.57) * 0.27,
            Math.sin(k * 0.57) * 0.27,
          ]
          rod(j % 2 ? gold : bronze, arc(j), arc(j + 1), 0.13 - j * 0.01, 0.12 - j * 0.01)
        }
      } else if (beetle) rod(gold, [s * 0.13, -0.12, 0.22], [s * 0.22, 0.02, 0.56], 0.084, 0.009)
      else {
        const tip = [s * (bat ? 0.4 : 0.23), bat ? 0.49 : 0.81, -0.06]
        rod(fur, [s * 0.15, 0.16, 0], tip, 0.12, bat ? 0.01 : 0.082)
        rod(tint, [s * 0.15, 0.2, 0.092], [tip[0], tip[1] - 0.025, 0.02], 0.07, 0.013)
      }
    }
    jewel(tint, 0, 0.17, 0.26, 0.055, 0.08, 0.05)
  })
  for (const s of sides)
    for (const front of [true, false]) {
      const limb = part(
        body,
        (front ? 'arm' : 'leg') + s,
        s * 0.21,
        0,
        (front ? 1 : -1) * (four ? 0.39 : 0.19),
      )
      paint(limb, ({ rod, oval, tri }) => {
        if (bat && front) {
          const edge = [0, 0, 0],
            peak = [s * 0.59, 0.46, -0.09]
          rod(black, edge, peak, 0.071, 0.036)
          for (let j = 0; j < 6; j++) {
            const wing = (i) => [s * i * 0.19, -0.39 + i * 0.09 + 0.16 * (i % 2), -0.18]
            tri(peak, wing(j), wing(j + 1), j % 2 ? tint : mix(tint, navy, 0.49))
            if (j % 2 === 0) rod(coal, peak, wing(j), 0.026, 0.012)
          }
          rod(coal, edge, [0, -0.39, -0.18], 0.05, 0.03)
        } else {
          const end = [beetle ? s * 0.29 : 0, bat ? -0.32 : -base + 0.08, 0.08]
          rod(fur, [0, 0, 0], end, beetle ? 0.065 : 0.129, 0.06)
          oval(four ? coal : tint, ...end, 0.104, 0.08, 0.12)
        }
      })
    }
}

function sentinel(root, { shape, tint }) {
  const oracle = shape === 'oracle',
    archer = shape === 'crossbow'
  const trim = oracle ? 0xd4a5ff : archer ? ice : gold
  const body = part(root, 'body', 0, 0.86, 0),
    head = part(body, 'head', 0, 0.91, 0)
  paint(body, ({ loft, rod, jewel }) => {
    loft(navy, [
      [oracle ? -0.77 : -0.19, 0.43, 0.33],
      [0.12, 0.27, 0.18],
      [0.18, 0.31, 0.23, 0, 0, trim],
      [0.6, 0.44, 0.27, 0, 0, mix(tint, navy, 0.68)],
      [0.73, 0.25, 0.19],
    ])
    for (const s of sides) {
      rod(trim, [s * 0.34, 0.62, 0.14], [0, 0.36, 0.27], 0.034)
      rod(tint, [s * 0.24, 0.58, -0.13], [s * 0.27, -0.53, -0.38], 0.11, 0.21)
    }
    jewel(tint, 0, 0.39, 0.26, 0.101, 0.158, 0.068)
  })
  paint(head, ({ loft, rod, oval, jewel }) => {
    oval(black, 0, 0, 0, 0.31, 0.32, 0.3)
    loft(mix(tint, navy, 0.53), [
      [-0.06, 0.365, 0.31, 0, -0.08],
      [0.12, 0.4, 0.41, 0, -0.02],
      [0.19, 0.39, 0.4, 0, -0.02, trim],
      [oracle ? 0.66 : 0.4, 0.084, 0.13, 0, -0.14],
    ])
    for (const s of sides) {
      rod(trim, [s * 0.045, 0.02, 0.3], [s * 0.19, 0.07, 0.25], 0.033, 0.018)
      if (!archer) rod(trim, [s * 0.27, 0.19, 0], [s * 0.51, 0.58, 0], 0.09, 0.01)
    }
    jewel(tint, 0, 0.16, 0.396, 0.085, 0.15, 0.06)
  })
  for (const s of sides) {
    const leg = part(body, 'leg' + s, s * 0.18, 0, 0)
    paint(leg, ({ rod, oval }) => {
      rod(steel, [0, 0, 0], [0, -0.7, 0], 0.158, 0.12)
      oval(coal, 0, -0.71, 0.06, 0.17, 0.15, 0.26)
    })
    const arm = part(body, 'arm' + s, s * 0.46, 0.58, 0)
    paint(arm, ({ rod, oval, jewel }) => {
      oval(trim, 0, 0, 0, 0.219, 0.186, 0.23)
      rod(navy, [0, 0, 0], [0, -0.59, 0.12], 0.152, 0.11)
      oval(steel, 0, -0.53, 0.12, 0.15, 0.16, 0.16)
      if (s > 0) {
        if (!archer && !oracle) {
          oval(navy, 0, -0.4, 0.29, 0.39, 0.55, 0.12)
          jewel(gold, 0, -0.4, 0.4, 0.26, 0.47, 0.07)
        }
      } else if (archer) {
        rod(leather, [0, -0.23, 0.14], [0, -1.23, 0.14], 0.08)
        for (const i of sides) {
          rod(trim, [0, -1.04, 0.14], [i * 0.47, -0.91, 0.14], 0.073, 0.024)
          rod(white, [i * 0.47, -0.91, 0.14], [0, -0.42, 0.14], 0.008)
        }
        rod(tint, [0, -1.1, 0.14], [0, -1.39, 0.14], 0.09, 0.01)
      } else {
        rod(bronze, [0, -0.54, -0.72], [0, -0.54, 0.63], 0.06)
        if (oracle) jewel(tint, 0, -0.54, 0.89, 0.18, 0.19, 0.28)
        else {
          rod(gold, [-0.26, -0.54, 0.35], [0.26, -0.54, 0.35], 0.06)
          rod(white, [0, -0.54, 0.35], [0, -0.54, 1.52], 0.14, 0.01, 4)
        }
      }
    })
  }
}
function alien(root, { tint }) {
  const skin = tint || 0xd5ddd0,
    shade = mix(skin, navy, 0.42),
    glow = 0x9dffb4
  const base = 1.18
  const body = part(root, 'body', 0, base, 0)
  const head = part(body, 'head', 0, 1.08, 0.02)
  paint(
    body,
    ({ loft, oval, rod }) => {
      loft(shade, [
        [-1.12, 0.16, 0.13],
        [-0.42, 0.2, 0.16],
        [0.08, 0.22, 0.17],
        [0.52, 0.18, 0.14],
        [0.78, 0.12, 0.1],
      ])
      oval(skin, 0, 0.18, 0.04, 0.2, 0.42, 0.16)
      rod(shade, [-0.08, 0.62, -0.02], [0.08, 0.62, -0.02], 0.05, 0.04)
    },
    alienMat,
  )
  paint(
    head,
    ({ oval, loft, jewel }) => {
    loft(skin, [
      [-0.28, 0.22, 0.2],
      [0.02, 0.34, 0.3],
      [0.38, 0.3, 0.26],
      [0.62, 0.16, 0.14],
    ])
    oval(shade, 0, 0.08, -0.12, 0.22, 0.28, 0.16)
    for (const s of sides) {
      oval(black, s * 0.13, 0.12, 0.24, 0.11, 0.14, 0.07)
      jewel(glow, s * 0.13, 0.12, 0.3, 0.035, 0.045, 0.03)
    }
    },
    alienMat,
  )
  for (const s of sides) {
    const leg = part(body, 'leg' + s, s * 0.12, -0.08, 0)
    paint(
      leg,
      ({ rod, oval }) => {
        rod(skin, [0, 0, 0], [s * 0.02, -1.08, 0.02], 0.07, 0.05)
        oval(shade, s * 0.02, -1.1, 0.08, 0.08, 0.05, 0.14)
      },
      alienMat,
    )
    const arm = part(body, 'arm' + s, s * 0.26, 0.58, 0.02)
    paint(
      arm,
      ({ rod, oval }) => {
        rod(skin, [0, 0, 0], [s * 0.06, -1.18, 0.08], 0.055, 0.04)
        oval(shade, s * 0.07, -1.2, 0.12, 0.07, 0.06, 0.1)
      },
      alienMat,
    )
  }
}
function creature(root, type) {
  const variant = monsters[type]
  if (variant?.shape)
    return variant.shape === 'alien'
      ? alien(root, variant)
      : ['oracle', 'crossbow', 'paladin'].includes(variant.shape)
        ? sentinel(root, variant)
        : wildBeast(root, variant)
  type = variant?.model ?? type
  if (type >= 5) return aquatic(root, type)
  const marmot = type === 0,
    boar = type === 1,
    wolf = type === 2,
    goblin = type === 3,
    golem = type === 4
  const fur = variant?.tint || [0xa75a32, 0xc3d0db, 0x326597, 0x6ab07d, 0x5ca7d2][type]
  const belly = [0xffd69a, 0xfff6e8, 0xdaffff, 0xa6d789, 0x94ecff][type]
  const shade = mix(fur, navy, 0.53)
  const four = boar || wolf
  const base = [0.435, 0.701, 0.758, 0.682, 1.04][type]
  const body = part(root, 'body', 0, base, 0)
  const head = part(
    body,
    'head',
    0,
    ...[
      [0.327, 0.158],
      [0.064, 0.535],
      [0.363, 0.549],
      [0.622, 0.089],
      [0.993, 0.152],
    ][type],
  )
  paint(body, ({ loft, rod, oval, jewel }) => {
    if (golem) {
      loft(
        shade,
        [
          [-0.282, 0.31],
          [0.187, 0.457],
          [0.701, 0.814],
          [1.003, 0.397],
        ],
        6,
      )
      jewel(ice, 0, 0.49, 0.617, 0.426, 0.472, 0.154)
      jewel(navy, 0, 0.491, 0.783, 0.246, 0.297, 0.081)
      jewel(white, 0, 0.492, 0.871, 0.122, 0.218, 0.048)
      for (let j = -2; j <= 2; j++)
        rod(
          j % 2 ? ice : gem,
          [j * 0.24, 0.678, -0.23],
          [j * 0.414, 1.507 - j * j * 0.1, -0.614],
          0.226,
          0.009,
          5,
        )
    } else if (goblin) {
      loft(0x5e4479, [
        [-0.237, 0.36],
        [0.14, 0.322],
        [0.341, 0.224],
        [0.438, 0.325],
      ])
      rod(leather, [0, -0.091, 0], [0, 0.031, 0], 0.367, 0.351, 10)
      jewel(gold, 0, -0.026, 0.367, 0.102, 0.107, 0.041)
      rod(red, [0, 0.262, 0], [0, 0.412, 0], 0.409, 0.346)
      rod(red, [0.241, 0.322, -0.235], [0.487, -0.087, -0.416], 0.089, 0.091)
    } else {
      oval(fur, 0, 0, 0, boar ? 0.509 : 0.358, boar ? 0.493 : 0.397, four ? 0.684 : 0.344)
      oval(belly, 0, -0.057, four ? 0.217 : 0.141, boar ? 0.422 : 0.296, 0.312, four ? 0.482 : 0.253)
      rod(
        fur,
        [0, 0.015, four ? -0.461 : -0.214],
        [0, wolf ? 0.412 : 0.178, wolf ? -1.132 : boar ? -0.832 : -0.631],
        0.131,
        wolf ? 0.208 : boar ? 0.033 : 0.106,
      )
      if (wolf) rod(white, [0, 0.412, -1.132], [0, 0.86, -1.281], 0.208, 0.006)
      if (four)
        for (let j = 0; j < 6; j++) {
          rod(
            wolf ? ice : shade,
            [0, 0.308, 0.409 - j * 0.148],
            [0, 0.812 - j * 0.048, 0.253 - j * 0.148],
            0.142,
            0.003,
            5,
          )
        }
    }
  })
  paint(head, ({ loft, oval, rod, jewel }) => {
    const w = wolf ? 0.319 : goblin ? 0.428 : 0.377
    if (golem) {
      loft(
        navy,
        [
          [-0.269, 0.272],
          [0.088, 0.387],
          [0.364, 0.247],
        ],
        7,
      )
      loft(
        fur,
        [
          [0.064, 0.456],
          [0.347, 0.383],
          [0.578, 0.148],
        ],
        7,
      )
      for (const i of sides) {
        rod(ice, [i * 0.037, -0.034, 0.368], [i * 0.236, 0.012, 0.29], 0.047, 0.063)
        rod(ice, [i * 0.29, 0.196, 0], [i * 0.537, 0.737, -0.1], 0.154, 0.001)
      }
      return
    }
    oval(fur, 0, 0, 0, w, 0.333, 0.349)
    for (const i of sides) {
      const x = w * 0.422 * i
      if (marmot) {
        oval(fur, 0.294 * i, 0.229, 0, 0.088, 0.106, 0.064)
        oval(strap, 0.294 * i, 0.229, 0.032, 0.055, 0.071, 0.044)
      } else if (goblin) {
        rod(fur, [i * 0.314, 0, 0], [i * 0.807, 0.245, -0.142], 0.165, 0.004)
        rod(belly, [i * 0.377, 0.005, 0.083], [i * 0.69, 0.193, -0.06], 0.098, 0.004)
        oval(gold, i * 0.493, -0.086, 0, 0.041, 0.067, 0.041)
      } else {
        rod(fur, [i * 0.194, 0.188, -0.061], [i * 0.371, 0.551, -0.156], 0.163, 0.006)
        rod(wolf ? gem : 0xe98799, [i * 0.224, 0.212, 0.04], [i * 0.345, 0.491, -0.093], 0.098, 0.002)
        if (wolf) rod(light, [i * 0.208, 0.066, 0.032], [i * 0.511, -0.158, -0.257], 0.226, 0.005)
      }
      oval(black, x, 0.035, 0.291, 0.081, 0.099, 0.063)
      oval(marmot ? white : wolf ? ice : shine, x, 0.031, 0.308, 0.072, 0.077, 0.068)
      oval(black, x * 0.93, 0.031, 0.355, 0.043, 0.062, 0.032)
      oval(white, x * 0.93 - 0.012, 0.048, 0.383, 0.017, 0.022, 0.009, 5)
      if (!marmot) rod(shade, [i * 0.058, 0.103, 0.341], [i * 0.291, 0.164, 0.238], 0.041, 0.055)
      if (boar || goblin)
        rod(
          white,
          [i * 0.183, -0.214, 0.293],
          [i * (boar ? 0.283 : 0.166), boar ? 0.054 : -0.091, 0.461],
          boar ? 0.077 : 0.042,
          0.003,
        )
    }
    if (marmot) {
      for (const i of sides) {
        rod(white, [i * 0.046, -0.159, 0.363], [i * 0.046, -0.262, 0.353], 0.048, 0.038, 4)
        rod(belly, [i * 0.021, -0.11, 0.34], [i * 0.229, -0.173, 0.312], 0.082, 0.071)
        rod(belly, [i * 0.229, -0.173, 0.312], [i * 0.409, -0.034, 0.29], 0.071, 0.001)
      }
      oval(black, 0, -0.071, 0.406, 0.077, 0.054, 0.044)
    } else if (boar) {
      rod(0xe89594, [0, -0.123, 0.242], [0, -0.118, 0.488], 0.157, 0.151, 9)
      for (const i of sides) oval(coal, 0.062 * i, -0.126, 0.487, 0.034, 0.051, 0.011)
    } else if (wolf) {
      rod(white, [0, -0.112, 0.244], [0, -0.129, 0.543], 0.153, 0.093)
      oval(black, 0, -0.068, 0.517, 0.089, 0.073, 0.064)
      jewel(ice, 0, 0.203, 0.302, 0.073, 0.12, 0.064)
    } else {
      rod(fur, [0, 0.022, 0.291], [0, -0.111, 0.487], 0.109, 0.064)
      rod(navy, [-0.17, -0.16, 0.306], [0.17, -0.16, 0.306], 0.013)
      loft(0x674699, [
        [0.154, 0.446, 0.357],
        [0.25, 0.472, 0.411, 0, 0, white],
        [0.395, 0.348, 0.283],
        [0.542, 0.137, 0.142, 0.159, -0.137],
        [0.421, 0.028, 0.021, 0.432, -0.143],
      ])
      oval(white, 0.432, 0.421, -0.143, 0.106, 0.107, 0.104)
    }
  })
  for (const i of sides) {
    const leg = part(body, 'leg' + i, i * (golem ? 0.27 : 0.211), 0, four ? -0.374 : 0)
    const arm = part(
      body,
      'arm' + i,
      i * (golem ? 0.738 : four ? 0.211 : 0.313),
      four ? 0 : goblin ? 0.281 : golem ? 0.654 : 0.109,
      four ? 0.377 : 0.053,
    )
    for (const limb of [leg, arm])
      paint(limb, ({ rod, oval }) => {
        const hand = limb === arm && !four
        const w = golem ? (hand ? 0.321 : 0.25) : boar ? 0.162 : 0.112
        const y = hand ? (golem ? -1.084 : goblin ? -0.55 : -0.32) : -base
        const x = hand ? i * (golem ? 0.352 : 0.093) : 0,
          z = hand ? 0.222 : 0.079
        rod(goblin ? leather : fur, [0, 0.027, 0], [x, y + 0.091, z], w * 1.23, w * 0.737)
        oval(
          golem ? gem : goblin && hand ? fur : shade,
          x,
          y + w * 0.733,
          z + 0.02,
          w * 1.138,
          w * 0.733,
          w * 1.351,
        )
        if (golem) {
          rod(ice, [x * 0.491, y * 0.491, z * 0.491], [x * 0.614, y * 0.614, z * 0.614], w * 1.066, w * 1.19)
          oval(fur, x, y + 0.237, z, w * 1.209, 0.24, w * 1.208, 6)
          if (hand) rod(ice, [0, 0, 0], [i * 0.328, 0.501, -0.105], 0.333, 0.006)
        }
        if (goblin && hand && i < 0) {
          rod(leather, [x, y - 0.151, z], [x - 0.34, y + 0.584, z + 0.25], 0.045, 0.066)
          rod(ice, [x - 0.214, y + 0.313, z + 0.172], [x - 0.416, y + 0.692, z + 0.316], 0.109, 0.184)
        }
      })
  }
}

// Mesh data stays shared across clones. Release the catalogue on renderer shutdown.
export function disposeModels() {
  for (const group of cache.values()) group.traverse((node) => node.geometry?.dispose())
  cache.clear()
  mat.dispose()
  alienMat.dispose()
}
function makeRod(hand) {
  const pole = part(hand, 'pole', -0.124, -0.628, 0.19)
  pole.visible = false
  paint(pole, ({ rod, oval }) => {
    rod(leather, [0, 0.38, 0], [0, -0.28, 0], 0.058, 0.044)
    rod(0xcb6933, [0, -0.28, 0], [0, -1.23, 0], 0.046, 0.025)
    for (const y of [0.38, 0.15, -0.21, -0.37, -0.79, -1.15])
      rod(gold, [0, y, 0], [0, y - 0.055, 0], y > -0.3 ? 0.062 : 0.044)
    rod(steel, [0, -0.18, 0], [0, -0.18, -0.15], 0.034)
    rod(gold, [-0.09, -0.18, -0.16], [0.09, -0.18, -0.16], 0.118)
    for (const side of sides) oval(navy, side * 0.094, -0.18, -0.16, 0.025, 0.09, 0.09)
  })
  const crank = part(pole, 'crank', 0.118, -0.18, -0.16)
  paint(crank, ({ rod }) => {
    rod(gold, [0, 0, 0], [0, 0.105, 0], 0.019)
    rod(leather, [0, 0.105, 0], [0.09, 0.105, 0], 0.032)
  })
  const flex = part(pole, 'flex', 0, -1.2, 0)
  paint(flex, ({ rod }) => {
    rod(navy, [0, 0, 0], [0, -0.63, -0.035], 0.03, 0.022)
    rod(navy, [0, -0.63, -0.035], [0, -1.16, -0.16], 0.022, 0.014)
    rod(gold, [0, -1.09, -0.14], [0, -1.18, -0.16], 0.026)
    rod(gold, [0, -0.58, -0.03], [0, -0.65, -0.04], 0.031)
  })
  part(flex, 'lineTip', 0, -1.18, -0.16)
}

// Attach each piece independently. Heroes with different loadouts share the same rig and meshes.
const fittings = new Map()
function outfit(bones, gear) {
  for (const [slot, id] of Object.entries(gear || {})) {
    const item = items[id]
    if (!item || item.slot !== slot) continue
    if (!fittings.has(id)) {
      const piece = new T.Group()
      piece.name = 'gear-' + id
      const tier = rarity(id)
      const trim = [steel, light, gold, 0xce90ff, shine][tier]
      const color =
        item.armorClass === 'cloth' ? 0x394780 : item.armorClass === 'leather' ? 0x693146 : 0x355372
      paint(piece, ({ rod, oval, loft, jewel }) => {
        if (slot === 'head') {
          const hood = item.armorClass !== 'mail'
          oval(color, 0, 0.015, -0.26, 0.425, 0.33, 0.287, 12)
          loft(
            color,
            [
              [0.09, 0.49, 0.5, 0, -0.045],
              [0.15, 0.505, 0.51, 0, -0.045, trim],
              [0.38, 0.42, 0.465, 0, -0.05],
              [hood ? 0.69 : 0.51, 0.11, 0.14, 0, -0.055, trim],
            ],
            12,
          )
          for (const s of sides) {
            oval(color, s * 0.404, -0.04, -0.04, 0.097, 0.225, 0.215)
            rod(trim, [s * 0.38, 0.17, 0.22], [s * 0.17, 0.25, 0.448], 0.034)
          }
          jewel(trim, 0, 0.235, 0.45, 0.092, 0.146, 0.055)
          if (!hood) rod(red, [0, 0.48, 0], [0, 0.66, -0.32], 0.115, 0.044)
        } else if (slot === 'chest') {
          loft(color, [
            [0.06, 0.342, 0.305],
            [0.15, 0.36, 0.33, 0, 0, trim],
            [0.49, 0.435, 0.346],
            [0.63, 0.32, 0.27, 0, 0, trim],
          ])
          for (const s of sides) {
            oval(color, 0.405 * s, 0.56, 0, 0.248, 0.18, 0.244)
            oval(trim, 0.405 * s, 0.6, 0, 0.256, 0.1, 0.248)
            jewel(trim, 0, 0.41, s * 0.35, 0.105, 0.15, 0.035)
          }
        } else if (slot === 'legs') {
          loft(color, [
            [-0.36, 0.171, 0.172],
            [-0.29, 0.17, 0.176, 0, 0, trim],
            [-0.04, 0.152, 0.162],
          ])
          oval(trim, 0, -0.29, 0.152, 0.1, 0.112, 0.053)
        } else if (slot === 'feet') {
          loft(color, [
            [-0.76, 0.16, 0.25, 0, 0.06, trim],
            [-0.652, 0.163, 0.244, 0, 0.06],
            [-0.5, 0.161, 0.176],
            [-0.42, 0.177, 0.2, 0, 0, trim],
          ])
        } else {
          const w = item.weapon
          const length = {
            dagger: 0.59,
            sword: 1.04,
            axe: 0.85,
            wand: 0.75,
            mace: 0.66,
            scepter: 0.91,
            staff: 1.24,
          }[w]
          rod(leather, [0, w === 'staff' ? -0.62 : -0.2, 0], [0, length, 0], 0.045)
          if (w === 'sword' || w === 'dagger') {
            rod(trim, [-0.22, 0.19, 0], [0.22, 0.19, 0], 0.04)
            loft(
              ice,
              [
                [0.21, 0.082, 0.046],
                [length - 0.18, 0.1, 0.053, 0, 0, trim],
                [length + 0.055, 0.005, 0.005],
              ],
              4,
            )
          } else if (w === 'axe') {
            for (const s of sides) jewel(light, 0.14 * s, length - 0.12, 0, 0.18, 0.25, 0.053)
          } else {
            oval(trim, 0, length, 0, 0.155, 0.137, 0.155, 8)
            jewel(w === 'mace' ? steel : ice, 0, length + 0.06, 0, 0.128, 0.26, 0.128)
          }
          jewel(trim, 0, 0.19, 0.06, 0.055, 0.092, 0.035)
        }
      })
      fittings.set(id, piece)
    }
    const parents =
      slot === 'head'
        ? [bones.head]
        : slot === 'chest'
          ? [bones.body]
          : sides.map((i) => bones[(slot === 'weapon' ? 'weapon' : 'leg') + i])
    for (const parent of parents)
      if (parent) {
        if (slot === 'weapon') parent.clear()
        parent.add(fittings.get(id).clone())
      }
  }
}

const sparkShape = new T.OctahedronGeometry(1)
const sparkMaterials = gmLook.aura.colors.map(
  (color, i) => new T.MeshBasicMaterial({ color, transparent: !!i, opacity: i ? 0.85 : 1, depthWrite: !i }),
)

function makeGmAura(group) {
  const aura = part(group, 'gmAura')
  const { count, radius } = gmLook.aura
  // Only the character itself should be selectable.
  aura.raycast = () => false
  for (let i = 0; i < count; i++) {
    const spark = new T.Mesh(sparkShape, sparkMaterials[i % sparkMaterials.length])
    const a = (i * 2 * pi) / count
    spark.position.set(Math.sin(a) * radius, 0, Math.cos(a) * radius)
    spark.rotation.y = a
    const size = i % 2 ? 0.085 : 0.125
    spark.scale.set(size * 0.48, size, size * 0.48)
    aura.add(spark)
  }
  return aura
}

function animateGmAura(aura, e, t) {
  aura.visible = e.anim !== 'dead'
  const { speed, height, bob, frequency } = gmLook.aura
  aura.position.y = height + (e.mount != null ? 0.8 : 0)
  aura.rotation.y = t * speed - aura.parent.rotation.y
  for (let i = 0; i < aura.children.length; i++)
    aura.children[i].position.y = Math.sin(t * frequency + i) * bob
}

const alienPool = new T.CircleGeometry(10.4, 28).rotateX(-pi / 2)
const alienRing = new T.RingGeometry(5.4, 7.6, 28).rotateX(-pi / 2)
const alienRingOuter = new T.RingGeometry(8.8, 11.6, 32).rotateX(-pi / 2)
const alienHaze = new T.CylinderGeometry(7.2, 10.2, 6.4, 18, 1, true)
const alienMote = new T.OctahedronGeometry(0.34)
const alienFade = 2.5

function alienGlow(color, opacity) {
  const material = new T.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    fog: false,
    forceSinglePass: true,
  })
  material.userData.base = opacity
  return material
}

function makeAlienAura(group) {
  const aura = part(group, 'alienAura')
  aura.raycast = () => false
  const pool = new T.Mesh(alienPool, alienGlow(0x6dffb0, 0.07))
  const ring = new T.Mesh(alienRing, alienGlow(0xb8ffd4, 0.26))
  const outer = new T.Mesh(alienRingOuter, alienGlow(0xc9a0ff, 0.2))
  const haze = new T.Mesh(alienHaze, alienGlow(0x8dffc4, 0.1))
  pool.position.y = 0.1
  ring.position.y = 0.14
  outer.position.y = 0.16
  haze.position.y = 2.8
  aura.add(pool, ring, outer, haze)
  const motes = new T.InstancedMesh(alienMote, alienGlow(0xffffff, 0.7), 18)
  motes.instanceMatrix.setUsage(T.DynamicDrawUsage)
  motes.boundingSphere = new T.Sphere(new T.Vector3(), 12)
  for (let i = 0; i < motes.count; i++) motes.setColorAt(i, new T.Color(i % 2 ? 0xe7fff2 : 0xd7b6ff))
  aura.add(motes)
  aura.userData.bits = { pool, ring, outer, haze, motes }
  aura.userData.presence = 0
  return aura
}

const moteTransform = new T.Matrix4()

export function updateAlienAura(aura, e, t, distance, dt = 0) {
  const want =
    e.anim !== 'dead' && e.hp !== 0 ? Math.max(0, Math.min(1, (32 - distance) / 20)) : 0
  const step = Math.max(0, dt) / alienFade
  const held = aura.userData.presence || 0
  const near = held + Math.max(-step, Math.min(step, want - held))
  aura.userData.presence = near
  aura.visible = near > 0.02
  if (!aura.visible) return
  const pulse = 0.72 + 0.28 * Math.sin(t * 2.6)
  const { pool, ring, outer, haze, motes } = aura.userData.bits
  aura.rotation.y = t * 0.22 - aura.parent.rotation.y
  ring.rotation.y = t * 0.55
  outer.rotation.y = -t * 0.34
  haze.scale.setScalar(0.94 + 0.08 * Math.sin(t * 1.7))
  pool.scale.setScalar(0.96 + 0.05 * Math.sin(t * 1.3))
  for (const mesh of aura.children) mesh.material.opacity = mesh.material.userData.base * near * pulse
  for (let i = 0; i < motes.count; i++) {
    const phase = (i * pi) / 9
    const a = t * (0.7 + phase * 0.08) + phase
    const orbit = 2.6 + (i % 6) * 1.45
    moteTransform.makeRotationY(a).setPosition(
      Math.sin(a) * orbit,
      0.45 + (i % 4) * 0.62 + Math.sin(t * 2.1 + phase) * 0.45,
      Math.cos(a) * orbit,
    )
    motes.setMatrixAt(i, moteTransform)
  }
  motes.instanceMatrix.needsUpdate = true
}

export function wearsGmCape(e) {
  return e?.kind === 'player' && !!e.gm && e.gmCape !== false
}

export function model(e, { showAura = true } = {}) {
  const gm = wearsGmCape(e)
  const key =
    e.kind === 'mob'
      ? e.mega
        ? e.dungeon
          ? 'abyss'
          : 'mega'
        : 'm' + e.type
      : e.kind === 'pet'
        ? 'p' + e.type
        : e.kind === 'station'
          ? 's' + (e.trade || e.id)
          : e.kind === 'guard'
            ? 'guard'
            : gm
              ? 'gm'
              : [e.kind, e.race, e.job, e.color, !!e.gear?.head].join('/')
  if (!cache.has(key)) {
    const template = new T.Group()
    if (e.kind === 'mob') {
      creature(template, e.type)
      if (e.mega) {
        template.scale.setScalar(e.dungeon ? raid.dungeon.scale : raid.scale)
        const halo = part(template, 'halo', 0, e.dungeon ? 0.64 : 1.55, 0)
        paint(halo, ({ jewel, rod }) => {
          for (let i = 0; i < 12; i++) {
            const angle = (i * pi) / 6,
              x = Math.sin(angle),
              z = Math.cos(angle)
            const radius = e.dungeon ? 0.52 : 0.94
            jewel(e.dungeon ? 0x76ffff : gold, x * radius, 0, z * radius, 0.043, i % 2 ? 0.11 : 0.19, 0.04)
            rod(
              e.dungeon ? 0x8051b9 : ice,
              [x * radius, 0, z * radius],
              [Math.sin(angle + pi / 6) * radius, 0, Math.cos(angle + pi / 6) * radius],
              0.009,
            )
          }
        })
      }
      const variant = monsters[e.type]
      if (variant?.model != null) {
        const body = template.getObjectByName('body')
        paint(body, ({ rod, jewel }) => {
          for (const s of sides)
            for (let i = 0; i < 3; i++) {
              const z = -0.42 + i * 0.26
              const length = 0.53 + 0.08 * (e.type - 8)
              rod(navy, [0.24 * s, 0.19, z], [0.39 * s, length, z - 0.2], 0.113, 0.036)
              jewel(variant.tint, 0.39 * s, length, z - 0.2, 0.09, 0.19, 0.09)
            }
        })
      }
    } else if (e.kind === 'pet') petModel(template, e)
    else if (e.kind === 'station') stationModel(template, e)
    else if (gm) gameMaster(template)
    else hero(template, e)
    template.userData.height = new T.Box3().setFromObject(template, true).max.y
    if (e.kind === 'player') makeRod(template.getObjectByName('arm-1'))
    cache.set(key, template)
  }
  const group = cache.get(key).clone()
  const bones = {}
  group.traverse((o) => {
    if (o.name) bones[o.name] = o
  })
  if (gm) {
    if (showAura) bones.gmAura = makeGmAura(group)
  } else if (e.kind === 'mob' && monsters[e.type]?.shape === 'alien') {
    bones.alienAura = makeAlienAura(group)
  } else if (e.kind === 'player') {
    outfit(bones, e.gear)
    if (e.gear?.head) group.userData.height = new T.Box3().setFromObject(group, true).max.y
  }
  group.userData.rig = { bones, base: bones.body.position.y, phase: 0, age: 0, previous: '', swing: 0 }
  return group
}

export function animate(group, e, t, dt) {
  const { rig: r } = group.userData
  const { bones: b, base } = r
  if (b.gmAura) animateGmAura(b.gmAura, e, t)
  const anim = e.anim || 'idle'
  if (anim !== r.previous) {
    r.age = 0
    r.previous = anim
  }
  r.age += dt
  const mob = e.kind === 'mob',
    shape = mob && monsters[e.type]?.shape,
    four =
      mob && ([1, 2].includes(monsters[e.type]?.model ?? e.type) || ['stag', 'ram', 'beetle'].includes(shape))
  const walk = anim === 'walk',
    strafe = anim === 'strafe',
    run = anim === 'run' || strafe || anim === 'swim'
  const air = anim === 'jump' || anim === 'fall',
    dead = anim === 'dead',
    hurt = anim === 'hurt'
  const swim = anim === 'swim' || anim === 'float'
  const crawl = anim === 'swim'
  const gathering = anim === 'gather'
  const dig = gathering ? (1 - Math.cos(r.age * 12)) / 2 : 0
  const cast = anim === 'cast',
    attack = anim === 'attack'
  const chopping = anim === 'chop',
    reaping = anim === 'reap',
    fishing = anim === 'fish' || anim === 'landFish',
    working = chopping || reaping || fishing
  if (b.pole) b.pole.visible = fishing
  if (b.sickle) b.sickle.visible = reaping
  if (b.axe) b.axe.visible = chopping
  // Accelerate into the impact, then ease back to the starting pose.
  const elapsed = cutting.swing - (e.toolSwing || 0)
  const stroke =
    anim === 'landFish'
      ? Math.sin(Math.PI * Math.min(1, r.age / cutting.fall))
      : working
        ? elapsed < cutting.impact
          ? (elapsed / cutting.impact) ** 2
          : Math.cos((((elapsed - cutting.impact) / (cutting.swing - cutting.impact)) * pi) / 2) ** 2
        : 0
  const backswing =
    anim === 'fish' && e.castLine != null ? Math.max(0, 1 - e.castLine / (cutting.castTime * 0.63)) : 0
  if (fishing) {
    b.pole.rotation.x = -0.67 - backswing * 0.78 - stroke * 0.14
    b.flex.rotation.x = 0.1 + 0.35 * stroke + 0.04 * Math.sin(t * 7)
    b.crank.rotation.x += dt * (e.toolSwing ? 20 : 2)
  }
  const strength = Math.sin(pi * Math.min(1, r.age / (cast ? 0.75 : 0.46)))
  const hit = attack ? strength : dig * 0.8,
    spell = cast ? 0.54 + strength * 0.46 : 0
  const pulse = Math.sin(t * 2.7),
    ease = 1 - Math.exp(-dt * (dead ? 6 : 15))
  r.phase += dt * (run ? 12 : walk ? 7 : 2)
  r.swing += ((run ? 0.71 : walk ? 0.371 : 0) - r.swing) * ease
  const stride = r.swing * Math.sin(r.phase),
    bounce = r.swing * Math.abs(Math.cos(r.phase))
  if (b.halo) {
    b.halo.visible = !dead
    b.halo.rotation.y += dt * (cast ? 1.9 : 0.54) * (1 + 0.2 * (e.phase || 0))
    b.halo.rotation.z = 0.14 * Math.sin(t * 2)
    b.halo.scale.setScalar((e.shield ? 1.65 : 1) + 0.08 * Math.sin(5 * t) + (cast ? 0.21 : 0))
  }
  if (b.limb0) {
    for (let i = 0; i < 8; i++)
      b['limb' + i].rotation.x =
        0.25 * Math.sin(t * 5 + i * 1.8) -
        hit * (e.mega ? 1.2 : 0.52) +
        (e.mega && cast ? 0.6 * Math.sin(t * 7 + i * 0.76) : 0)
    b.head.position.y = 0.07 + 0.026 * pulse
    if (b.bowl) {
      b.liquid.rotation.z = 0.09 * Math.sin(t * 3)
      b.liquid.rotation.x = 0.08 * Math.sin(t * 5) + r.swing * 0.15
      for (let i = 0; i < 5; i++) {
        const a = (i * 2 * pi) / 5 + t * 0.36
        b['bubble' + i].position.set(
          Math.sin(a) * 0.358,
          ((t * 0.26 + i * 0.13) % 0.59) - 0.29,
          Math.cos(a) * 0.358,
        )
      }
    }
  }
  const windup = attack ? Math.sin(2 * pi * Math.min(1, r.age / 0.46)) : 0
  const whirl = !mob && attack && ((e.job === 0 && e.skill === 2) || (e.job === 2 && e.skill === 3))
  const wave =
    !mob &&
    (attack || cast) &&
    ((e.job === 1 && e.skill === 2) || (e.job === 3 && (e.skill === 2 || e.skill === 3)))
  const twist = reaping
    ? -0.28 + 0.79 * stroke
    : chopping
      ? 0.39 - 0.56 * stroke
      : whirl
        ? 2 * pi * Math.min(1, r.age / 0.37)
        : attack && !mob
          ? 0.98 * hit - 0.45 * windup
          : stride * 0.117
  const blend = (obj, key, value) => {
    obj[key] += (value - obj[key]) * ease
  }
  const lift =
    b.insignia && !working
      ? gmLook.hover * Math.sin(2.4 * t)
      : 0.008 * pulse + 0.076 * bounce - 0.151 * stride * stride
  blend(
    b.body.position,
    'y',
    dead ? 0.244 : swim ? (crawl ? 0.05 : -0.31) + 0.054 * Math.sin(t * 4) : base - dig * 0.13 + lift,
  )
  blend(
    b.body.rotation,
    'x',
    dead
      ? -1.48
      : swim
        ? crawl
          ? 1.18
          : 0.15
        : fishing
          ? 0.055 - stroke * 0.2 - backswing * 0.16
          : reaping
            ? 0.26 + 0.27 * stroke
            : chopping
              ? -0.07 + stroke * 0.31
              : hurt
                ? -0.39
                : hit * 0.285 + r.swing * 0.197,
  )
  blend(b.body.rotation, 'z', dead ? 0.267 : strafe ? -0.157 : stride * 0.061)
  if (!whirl && b.body.rotation.y > pi) b.body.rotation.y -= pi * 2
  blend(b.body.rotation, 'y', twist)
  if (b.eyes) {
    const blink = Math.abs(((t + group.id * 0.113) % 4.21) - 2.105)
    b.eyes.scale.y = dead ? 0.073 : Math.min(1, 0.073 + blink * 13)
  }
  blend(b.head.rotation, 'x', pulse * 0.036 - stride * 0.083 + (air ? 0.112 : 0) + (four ? hit * 0.343 : 0))
  blend(b.head.rotation, 'y', Math.sin(t * 1.57) * 0.091 - (mob ? 0 : hit * 0.76))
  if (swim) blend(b.head.rotation, 'x', crawl ? -1.05 : -0.2)
  if (e.kind === 'pet') b.body.position.z = attack ? 0.36 * hit : 0.16 * dig
  if (b.cape) blend(b.cape.rotation, 'x', 0.06 + pulse * 0.044 + r.swing * 0.567 + (air ? 0.483 : 0))
  for (const i of sides) {
    const arm = b['arm' + i].rotation,
      leg = b['leg' + i].rotation
    blend(
      leg,
      'x',
      air ? 0.521 * i : strafe ? 0 : stride * i * (!mob && (e.job === 1 || e.job === 3) ? 0.58 : 1),
    )
    blend(leg, 'z', strafe ? i * (0.255 + stride * 0.286) : i * 0.075)
    const action = four
      ? -0.42 * hit
      : spell * (i < 0 ? -2.36 : -1.16) -
        hit * (i < 0 ? 1.526 : e.job === 2 ? 0.891 : 0.277) -
        (i < 0 ? windup * 0.49 : 0)
    if (!working)
      blend(
        arm,
        'x',
        wave
          ? -1.85 - 0.35 * (cast ? spell : hit)
          : -stride * i * (four ? 1 : 0.711) + action + pulse * 0.038 - (air ? 0.513 : 0),
      )
    blend(
      arm,
      'z',
      four
        ? 0
        : wave
          ? i * (1.05 + 0.25 * (cast ? spell : hit))
          : i * (0.071 + (air ? 0.812 : 0) + (dead ? 0.344 : 0) + spell * 0.322 + hit * 0.209),
    )
    blend(arm, 'y', i * (hit * 0.47 + spell * 0.433))
    if (swim) {
      const beat = t * (crawl ? 5.2 : 2.4) + (i < 0 ? pi : 0)
      arm.x = crawl ? -1.65 + 1.45 * Math.cos(beat) : -0.44 + 0.3 * Math.sin(beat)
      arm.z = i * (crawl ? 0.5 + 0.46 * Math.sin(beat) : 1.15 + 0.19 * Math.sin(beat))
      arm.y = i * 0.25
      leg.x = 0.32 * Math.sin(beat * 3) - (crawl ? 0 : 0.2)
    } else if (fishing) {
      const reel = Math.sin(b.crank.rotation.x)
      arm.x = -1.12 - 0.6 * backswing - 0.36 * stroke + (i > 0 ? 0.12 * reel : pulse * 0.025)
      arm.y = i > 0 ? -0.62 : 0.23
      arm.z = i > 0 ? -0.49 : 0.18
      leg.x = i * 0.2
    } else if (reaping) {
      // Draw the sickle across the stalks while gathering them with the free hand.
      const speed = e.toolSwing ? 1 : ease
      arm.x += ((i < 0 ? -1.54 - 0.18 * stroke : -1.17 - 0.27 * stroke) - arm.x) * speed
      arm.z += ((i < 0 ? -0.46 + 1.06 * stroke : 0.12 - 0.35 * stroke) - arm.z) * speed
      leg.x = i * 0.26
      b.sickle.rotation.y = 0.35 + stroke * 1.08
    } else if (chopping) {
      const lift = i < 0 ? -2.62 + stroke * 1.35 : -0.68 + stroke * 0.65
      arm.x += (lift - arm.x) * (e.toolSwing ? 1 : ease)
      arm.y = i < 0 ? 0.31 : 0
      arm.z = i * 0.21 * (1 - stroke)
      leg.x = i * 0.18
      if (i < 0) b.axe.rotation.x = -0.19 + 0.29 * stroke
    }
    if (shape === 'bat') {
      arm.z = i * (0.28 + Math.sin(11 * t) * 0.54)
      b.body.position.y = base + 0.13 * Math.sin(5 * t)
    }
    if (shape === 'crossbow' && (attack || cast)) arm.x = -1.53 - hit * 0.2
    const weapon = b['weapon' + i]
    if (weapon) {
      weapon.visible = !working && !swim
      const mage = e.job === 1,
        rogue = e.job === 2
      const grip = mage ? 0.12 : rogue ? 0.66 : 0.51
      blend(
        weapon.rotation,
        'x',
        grip + hit * (rogue ? 0.79 : 1.54) + spell * 1.85 + stride * i * 0.65 - windup * 0.472,
      )
      blend(weapon.rotation, 'y', -0.28 + hit * i * 0.8)
      blend(weapon.rotation, 'z', mage ? 0.327 : -i * (rogue ? 2.16 - hit * 1.29 : 0.91 - hit * 0.83))
    }
  }
}
