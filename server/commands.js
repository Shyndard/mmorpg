import { places, limit, blocked, height } from '../shared/world.js'
import { monsters, server, resetPlayer, setLevel, game } from './data.js'
import { maxLevel } from '../shared/rules.js'

export function command(sim, c, p, text) {
  if (!c.dev) return sim.error(p, 'Commandes réservées au développement local.')
  const [cmd, ...args] = text.split(/\s+/)
  if (p.world === 'plelan' && ['/spawn', '/teleport'].includes(cmd))
    return sim.error(p, 'Commande indisponible sur cette carte.')
  const [a, b] = args.map(Number)
  const feedback = (text) => c.send({ op: 'chat', name: 'Frostvale', text, channel: 'Système' })
  switch (cmd) {
    case '/level':
      if (!Number.isInteger(a) || a < 1 || a > maxLevel) break
      setLevel(p, a)
      p.xp = 0
      sim.emit({ op: 'level', id: p.id, level: p.level }, p)
      return
    case '/heal':
      if (!p.hp) resetPlayer(p)
      p.hp = p.maxHp
      p.resource = p.maxResource
      return feedback('Vie et ressource restaurées.')
    case '/god':
      p.god = !p.god
      return feedback('Invincibilité ' + (p.god ? 'activée.' : 'désactivée.'))
    case '/time':
      if (!Number.isFinite(a) || a < 0 || a > 24) break
      sim.hour = a % 24
      return feedback('Heure du monde modifiée.')
    case '/spawn': {
      const type = a ?? 0
      if (!Number.isInteger(type) || !monsters[type]) break
      if ((monsters[type].world ?? 'frostvale') !== (p.world ?? 'frostvale'))
        return sim.error(p, 'Cette créature n’appartient pas à cette carte.')
      if (sim.extra >= server.maxExtraMobs)
        return sim.error(p, 'Limite de créatures supplémentaires atteinte.')
      const m = sim.spawn(type, p.x + Math.sin(p.yaw) * 2.6, p.z + Math.cos(p.yaw) * 2.6)
      if (m) {
        sim.extra++
        return feedback(m.name + ' apparaît.')
      }
      break
    }
    case '/teleport': {
      const point =
        args.length === 1 && Number.isInteger(a) ? (a === 0 ? game.spawn : places[a]) : { x: a, z: b }
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.z)) break
      const { x, z } = point
      if (Math.max(Math.abs(x), Math.abs(z)) >= limit || blocked(x, z, 0.36, true))
        return sim.error(p, 'Position inaccessible.')
      Object.assign(p, {
        x,
        z,
        y: height(x, z),
        vy: 0,
        charge: null,
        input: null,
        auto: null,
        cast: 0,
        action: 0,
        jump: false,
      })
      return
    }
  }
  sim.error(
    p,
    'Commandes : /teleport x z, /level 1–' +
      maxLevel +
      ', /heal, /spawn 0–' +
      (monsters.length - 1) +
      ', /time 0–24, /god',
  )
}
