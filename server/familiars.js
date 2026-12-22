import familiars from '../config/familiars.json' with { type: 'json' }
import { height, move, canInteract, cityTree } from '../shared/world.js'
import { unlockedGather } from '../shared/professions.js'
import { act, distance, dt, face, game, living } from './data.js'
import { hit } from './combat.js'
import { addItem, notify } from './progression.js'
import economy from '../config/economy.json' with { type: 'json' }

export function petStats(p) {
  const kind = familiars.kinds[p.profile.familiar] || familiars.kinds.octopus
  const learned = p.profile.petLearned || []
  const hide = learned.includes(2)
  return {
    ...kind,
    hp: kind.hp + (hide ? 25 : 0),
    name: p.profile.petName || kind.name,
  }
}

export function dismissPet(sim, p) {
  if (p.pet) sim.pets.delete(p.pet)
  p.pet = null
}

export function spawnPet(sim, p) {
  if (p.profile.petOut === false) {
    dismissPet(sim, p)
    return null
  }
  const stats = petStats(p)
  const pet = {
    id: 'f' + p.id,
    kind: 'pet',
    instance: p.instance,
    owner: p.id,
    type: p.profile.familiar,
    name: stats.name,
    x: p.x + 1.2,
    z: p.z,
    y: height(p.x + 1.2, p.z),
    yaw: p.yaw,
    hp: stats.hp,
    maxHp: stats.hp,
    level: p.level,
    anim: 'idle',
    skill: -1,
    swing: 0,
    gather: 0,
    dead: false,
    job: 0,
    race: 0,
    color: '#88ccee',
  }
  sim.pets.set(pet.id, pet)
  p.pet = pet.id
  return pet
}

export function refreshPet(sim, p) {
  if (p.profile.petOut === false) {
    dismissPet(sim, p)
    return null
  }
  const pet = sim.pets.get(p.pet)
  if (!pet) return spawnPet(sim, p)
  const stats = petStats(p)
  pet.type = p.profile.familiar
  pet.name = stats.name
  pet.maxHp = stats.hp
  if (pet.hp > pet.maxHp) pet.hp = pet.maxHp
  pet.level = p.level
  return pet
}

export function stepPet(sim, pet) {
  const owner = sim.players.get(pet.owner)
  if (!owner) {
    sim.pets.delete(pet.id)
    return
  }
  if (!living(pet) || pet.dead) {
    pet.hp = 0
    act(pet, 'dead', 0)
    return
  }
  const stats = petStats(owner)
  pet.swing = Math.max(0, pet.swing - dt)
  pet.gather = Math.max(0, pet.gather - dt)
  const learned = owner.profile.petLearned || []
  const tasks = owner.profile.petTasks || { attack: true, gather: false, guard: true }
  if (!living(owner)) {
    follow(pet, owner, stats.speed)
    return
  }
  if (tasks.guard && learned.includes(4) && owner.recovery && owner.hp < owner.maxHp) {
    for (const m of sim.mobs.values())
      if (living(m) && m.aggro === owner.id && distance(pet, m) < 8) {
        m.aggro = pet.id
        break
      }
  }
  const prey = owner.auto && sim.mobs.get(owner.auto)
  if (tasks.attack && learned.includes(0) && living(prey) && prey.level <= owner.level && distance(pet, prey) < 14) {
    face(pet, prey)
    if (distance(pet, prey) > stats.range) walk(pet, prey, stats.speed)
    else if (!pet.swing) {
      act(pet, 'attack', game.attackDuration)
      pet.swing = stats.period
      hit(sim, pet, prey, stats.damage)
    }
    return
  }
  if (tasks.gather && learned.includes(1) && !pet.gather) {
    let best = null,
      bestD = 7
    for (const node of sim.nodes.values()) {
      if (!node.hp || node.cutter || node.city || (node.tree && cityTree(node.x, node.z))) continue
      if (!unlockedGather(owner.profile, node.item)) continue
      const d = distance(pet, node)
      if (d < bestD) {
        best = node
        bestD = d
      }
    }
    if (best) {
      if (!canInteract(pet, best) && distance(pet, best) > 1.6) walk(pet, best, stats.speed)
      else {
        const bonus = learned.includes(3) ? 1 : 0
        best.hp = 0
        sim.regrowing.add(best)
        best.readyAt = sim.time + economy.regrowth
        addItem(owner.profile, best.item, 1 + bonus)
        owner.profile.trades[economy.fields[best.item].trade]++
        owner.profileDirty = true
        pet.gather = 6
        notify(sim, owner, pet.name + ' a récolté ' + best.name + '.', 'Familier')
      }
      return
    }
  }
  follow(pet, owner, stats.speed)
}

function follow(pet, owner, speed) {
  const dest = {
    x: owner.x - Math.sin(owner.yaw) * familiars.follow,
    z: owner.z - Math.cos(owner.yaw) * familiars.follow,
  }
  if (distance(pet, owner) > familiars.leash) {
    pet.x = dest.x
    pet.z = dest.z
    pet.y = height(pet.x, pet.z)
    return
  }
  if (distance(pet, dest) > 0.4) walk(pet, dest, speed)
  else act(pet, 'idle', 0)
}

function walk(pet, dest, speed) {
  const d = distance(pet, dest)
  if (d < 0.08) return
  face(pet, dest)
  const step = Math.min(d, speed * dt)
  move(pet, Math.sin(pet.yaw) * step, Math.cos(pet.yaw) * step)
  pet.y = height(pet.x, pet.z)
  act(pet, 'run', 0)
}

export function familiarAction(sim, p, msg) {
  const { action, name, key, index } = msg
  if (action === 'rename') {
    const next = typeof name === 'string' ? name.normalize('NFC').trim() : ''
    if (!/^[\p{L}\p{N} _'’\-]{1,18}$/u.test(next)) return sim.error(p, 'Nom de familier invalide.')
    p.profile.petName = next
    refreshPet(sim, p)
    p.profileDirty = true
    return
  }
  if (action === 'summon') {
    const next = key || p.profile.familiar
    if (!p.profile.familiars.includes(next)) return sim.error(p, 'Familier indisponible.')
    const defaults = new Set(['Boule', ...Object.values(familiars.kinds).map((kind) => kind.name)])
    if (!p.profile.petName || defaults.has(p.profile.petName)) p.profile.petName = familiars.kinds[next].name
    p.profile.familiar = next
    p.profile.petOut = true
    const pet = refreshPet(sim, p)
    pet.hp = pet.maxHp
    pet.dead = false
    pet.x = p.x + 1.2
    pet.z = p.z
    pet.y = height(pet.x, pet.z)
    p.profileDirty = true
    notify(sim, p, pet.name + ' vous rejoint.', 'Familier')
    return
  }
  if (action === 'dismiss') {
    if (!p.pet && p.profile.petOut === false) return sim.error(p, 'Aucun familier invoqué.')
    p.profile.petOut = false
    dismissPet(sim, p)
    p.profileDirty = true
    notify(sim, p, 'Familier révoqué.', 'Familier')
    return
  }
  if (action === 'petTask') {
    const task = msg.task
    if (!['attack', 'gather', 'guard'].includes(task)) return sim.error(p, 'Tâche inconnue.')
    p.profile.petTasks ||= { attack: true, gather: false, guard: true }
    p.profile.petTasks[task] = !!msg.on
    p.profileDirty = true
    notify(
      sim,
      p,
      (task === 'attack' ? 'Attaque' : task === 'gather' ? 'Récolte' : 'Garde') +
        (p.profile.petTasks[task] ? ' activée.' : ' désactivée.'),
      'Familier',
    )
    return
  }
  if (action === 'learnPet') {
    const node = familiars.nodes[index]
    const learned = p.profile.petLearned
    if (!node || learned.includes(index) || p.level < node.level)
      return sim.error(p, 'Talent de familier indisponible.')
    if (node.requires && !node.requires.some((id) => learned.includes(id)))
      return sim.error(p, 'Prérequis manquant.')
    learned.push(index)
    refreshPet(sim, p)
    p.profileDirty = true
    return
  }
  if (action === 'revivePet') {
    const npc = sim.npcs.get(familiars.reviveNpc)
    if (!npc || !canInteract(p, npc)) return sim.error(p, 'Joël doit examiner votre familier.')
    const pet = sim.pets.get(p.pet)
    if (!pet || living(pet)) return sim.error(p, 'Votre familier n’a pas besoin de soins.')
    pet.hp = pet.maxHp
    pet.dead = false
    pet.x = p.x + 1
    pet.z = p.z
    act(pet, 'idle', 0)
    notify(sim, p, pet.name + ' reprend des forces.', 'Familier')
  }
}
