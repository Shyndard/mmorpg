import * as T from 'three'

// Draw only when the model or rotation changes, before the next world frame.
// Reuse the game's context and the exact same meshes as remote players.
export function previewRoom(canvas, renderer, state) {
  const scene = new T.Scene()
  const key = new T.DirectionalLight(0xffebcc, 2.45)
  key.position.set(-2, 3, 4)
  const rim = new T.DirectionalLight(0x84cdff, 3.2)
  rim.position.set(1, 2, -3)
  scene.add(key, rim, new T.HemisphereLight(0xe4f6ff, 0xd3c0eb, 1.95))
  const camera = new T.OrthographicCamera(-1.5, 1.5, 1.5, -1.5, 0.1, 10)
  let hero, dirty, last
  function rotate(amount) {
    state.angle += amount
    dirty = true
  }
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId)
    last = e.clientX
  }
  canvas.onpointermove = (e) => {
    if (!canvas.hasPointerCapture(e.pointerId)) return
    rotate((e.clientX - last) * 0.018)
    last = e.clientX
  }
  return {
    rotate,
    display(object, height, zoom = 2.32 / height) {
      if (hero) scene.remove(hero)
      hero = object
      scene.add(hero)
      camera.position.set(0, height * 0.57, 4)
      camera.lookAt(0, height * 0.5, 0)
      camera.zoom = zoom
      camera.updateProjectionMatrix()
      dirty = true
    },
    draw(limit = 480) {
      if (!dirty) return
      const size = renderer.getSize(new T.Vector2())
      const side = Math.min(limit, size.x, size.y)
      const px = Math.round(side * renderer.getPixelRatio())
      const viewport = renderer.getViewport(new T.Vector4())
      hero.rotation.y = state.angle
      renderer.setViewport(0, 0, side, side)
      renderer.render(scene, camera)
      renderer.setViewport(viewport)
      canvas.width = canvas.height = px
      canvas
        .getContext('2d')
        .drawImage(renderer.domElement, 0, renderer.domElement.height - px, px, px, 0, 0, px, px)
      dirty = false
    },
  }
}
