import plelan from '../config/plelan.json' with { type: 'json' }
import * as T from 'three'
import { profileKey } from './graphics.js'

export function sky(scene, renderer) {
  const sun = new T.DirectionalLight(0xffecc9, 2),
    fill = new T.HemisphereLight(0xd0eeff, 0xd4b2d8, 1.9)
  scene.add(sun, sun.target, fill)
  const sc = sun.shadow.camera
  Object.assign(sc, { near: 0.1, far: 130, left: -26, right: 26, bottom: -26, top: 26 })
  sc.updateProjectionMatrix()
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.bias = -0.0002
  sun.shadow.normalBias = 0.035
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const fog = (scene.fog = new T.Fog(0xcce8ff, 25, 220))
  const uniforms = {
    topColor: { value: new T.Color() },
    horizon: { value: fog.color },
    lightDir: { value: new T.Vector3() },
    day: { value: 1 },
    gold: { value: 0 },
  }
  const dome = new T.Mesh(
    new T.SphereGeometry(880, 40, 26),
    new T.ShaderMaterial({
      uniforms,
      depthWrite: false,
      side: T.BackSide,
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 v;uniform vec3 topColor,horizon,lightDir;uniform float day,gold;
  float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){
   vec3 d=normalize(v);
   vec3 col=mix(horizon,topColor,smoothstep(-.04,.55,d.y));
   float r=distance(d,lightDir);
   col+=mix(vec3(.58,.8,1.),vec3(1.,.65,.24),day)*(1.-smoothstep(.033,.035,r)+.5*exp(-9.*r)+gold*.6*exp(-3.*r));
   vec2 st=d.xz/(max(.0,d.y)+.2)*270.;
   col+=float(hash(floor(st))>.997)*(1.-smoothstep(.0,.28,length(fract(st)-.5)))*(1.-day)*smoothstep(.05,.4,d.y);
   gl_FragColor=vec4(col,1.);
   #include <colorspace_fragment>
  }`,
    }),
  )
  dome.renderOrder = -5
  scene.add(dome)
  let seed = 4391
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const mountain = new T.Group()
  for (let layer = 0; layer < 2; layer++) {
    const pos = [],
      colors = []
    const put = (a, b, c, color) => {
      pos.push(...a, ...b, ...c)
      for (let i = 0; i < 3; i++) colors.push(...color)
    }
    for (let i = 0; i < 38; i++) {
      const a = ((i + random()) * Math.PI) / 19,
        radius = 510 + layer * 110,
        h = 60 + random() * 150 - layer * 32,
        x = Math.sin(a) * radius,
        z = Math.cos(a) * radius,
        w = 85 + random() * 110
      const top = [x, h, z],
        sides = 10,
        ph = random()
      const row = [[], [], [], []]
      for (let j = 0; j < sides; j++) {
        const t = ph + (2 * Math.PI * j) / sides,
          k = w * (0.65 + random() * 0.5),
          u = Math.sin(t) * k,
          v = Math.cos(t) * k,
          y = 0.12 + random() * 0.45
        for (const [l, f] of [0.09 + random() * 0.06, y, 0.68 + random() * 0.28, 1.3].entries()) {
          row[l].push([x + u * f + f * 35, h * (1 - f), z + v * f])
        }
      }
      for (let j = 0; j < sides; j++) {
        const next = (j + 1) % sides
        const lit = 0.6 + random() * 0.42
        const snow = new T.Color(lit > 0.84 ? 0xfff0ee : 0xc2d7ff).multiplyScalar(lit)
        put(top, row[0][j], row[0][next], snow)
        for (let l = 0; l < 3; l++) {
          const [p, q, r, s] = [row[l][j], row[l][next], row[l + 1][j], row[l + 1][next]]
          const stone = new T.Color([0x6a82a9, 0x5577a2, 0x899ac1][Math.floor(random() * 3)]).multiplyScalar(
            lit,
          )
          put(p, q, r, l === 0 ? snow : stone)
          put(r, q, s, l === 0 && random() > 0.25 ? snow : stone)
        }
      }
    }
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    mountain.add(
      new T.Mesh(
        geo,
        new T.MeshBasicMaterial({
          fog: false,
          vertexColors: true,
          transparent: true,
          opacity: 0.66,
          side: T.DoubleSide,
          depthWrite: true,
        }),
      ),
    )
  }
  scene.add(mountain)
  const pts = new Float32Array(3000).map(() => random() * 30 - 15)
  const snowGeo = new T.BufferGeometry()
  snowGeo.setAttribute('position', new T.BufferAttribute(pts, 3))
  const snow = new T.Points(
    snowGeo,
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 }, eye: { value: new T.Vector3() } },
      vertexShader: `uniform float time;uniform vec3 eye;varying float alpha;void main(){
 vec3 p=position;p.y-=time*(.45+.22*sin(p.x));p.x+=.45*time+sin(time+p.z)*.4;
 p=mod(p-eye+15.,30.)-15.;alpha=.85*smoothstep(.35,2.,length(p))*(1.-smoothstep(10.,15.,length(p)));
 vec4 mv=modelViewMatrix*vec4(p+eye,1.);gl_Position=projectionMatrix*mv;gl_PointSize=clamp(18./-mv.z,1.,5.);}`,
      fragmentShader: `varying float alpha;void main(){gl_FragColor=vec4(.95,.99,1.,alpha*(1.-smoothstep(.23,.5,length(gl_PointCoord-.5))));}`,
    }),
  )
  snow.frustumCulled = false
  scene.add(snow)
  const c = (x) => new T.Color(x)
  let last = ''
  return (t, hour, camera, profile, world, dread = 0) => {
    mountain.visible = world !== 'plelan'
    const key = profileKey(profile) + (world === 'plelan' ? '/plelan' : '')
    if (key !== last) {
      renderer.shadowMap.enabled = sun.castShadow = profile.shadows
      snow.visible = profile.flakes > 0
      snowGeo.setDrawRange(0, profile.flakes)
      fog.near = profile.far * (world === 'plelan' ? plelan.fogStart : 0.23)
      fog.far = profile.far
      last = key
    }
    const a = ((hour - 6) * Math.PI) / 12,
      y = Math.sin(a),
      day = T.MathUtils.smoothstep(y, -0.24, 0.32),
      gold = Math.exp(-Math.pow((y - 0.14) * 4, 2))
    const dir = uniforms.lightDir.value.set(Math.cos(a), y, -0.48).normalize()
    if (y < -0.03) dir.negate()
    sun.target.position.copy(camera.position)
    sun.position.copy(camera.position).addScaledVector(dir, 60)
    sun.position.y = camera.position.y + Math.max(19, dir.y * 60)
    sun.intensity = 0.55 + day * 1.6
    sun.color
      .copy(c(0x87abff))
      .lerp(c(0xffe6bf), day)
      .lerp(c(0xffad6a), gold * 0.82)
    fill.intensity = 0.58 + day * 1.4
    fill.color.copy(c(0x6a86de)).lerp(c(0xd8ebff), day)
    fog.color
      .copy(c(0x243b66))
      .lerp(c(0xd6e9fc), day)
      .lerp(c(0xffd0ab), gold * 0.86)
    uniforms.topColor.value
      .copy(c(0x08122f))
      .lerp(c(0x509ee5), day)
      .lerp(c(0x746ab0), gold * 0.85)
    if (world === 'plelan') {
      const near = Math.max(0, Math.min(1, dread))
      sun.intensity *= 0.7 - near * 0.66
      fill.intensity *= 0.74 - near * 0.7
      sun.color.lerp(c(0x4a5860), 0.38).lerp(c(0x0c1214), near * 0.72)
      fill.color.lerp(c(0x2a363c), 0.42).lerp(c(0x080c0e), near * 0.76)
      fog.color.copy(c(0x141c1c)).lerp(c(0x4a5854), day * 0.55).lerp(c(0x020304), near * 0.92)
      uniforms.topColor.value.copy(c(0x070b0e)).lerp(c(0x314248), day * 0.7).lerp(c(0x010203), near * 0.94)
      fog.near = Math.max(5, profile.far * (plelan.fogStart - near * 0.38))
    }
    uniforms.day.value = day
    uniforms.gold.value = gold
    dome.position.copy(camera.position)
    mountain.position.copy(camera.position).multiplyScalar(0.85)
    for (let m of mountain.children)
      m.material.color
        .copy(c(0x1e3468))
        .lerp(c(0xffffff), day)
        .lerp(fog.color, 0.18 + gold * 0.19)
    snow.material.uniforms.eye.value.copy(camera.position)
    snow.material.uniforms.time.value = t
    return day
  }
}
