import { fits, fitsBag } from './balances.js'
import familiars from '../config/familiars.json' with { type: 'json' }
import { height, move, clearLine, cityTree, solid, swimming } from '../shared/world.js'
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
  const pet = sim.pets.get(p.pet)
  if (pet) {
    p.petGatherAt = sim.time + pet.gather
    p.petSwingAt = sim.time + pet.swing
    sim.pets.delete(p.pet)
  }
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
    world: p.world,
    instance: p.instance,
    owner: p.id,
    type: p.profile.familiar,
    name: stats.name,
    x: p.x,
    z: p.z,
    y: p.y,
    yaw: p.yaw,
    hp: stats.hp,
    maxHp: stats.hp,
    level: p.level,
    anim: 'idle',
    skill: -1,
    swing: Math.max(0, (p.petSwingAt ?? 0) - sim.time),
    gather: Math.max(0, (p.petGatherAt ?? 0) - sim.time),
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

export function movePetToInstance(sim, p) {
  const pet = sim.pets.get(p.pet)
  if (!pet) return
  Object.assign(pet, {
    world: p.world,
    instance: p.instance,
    x: p.x,
    z: p.z,
    y: p.y,
    task: null,
    trail: [],
    swing: 0,
  })
  act(pet, living(pet) ? 'idle' : 'dead', 0)
}

function workTarget(sim, pet, owner, tasks, learned) {
  const permitted = (node) =>
    node?.hp &&
    !node.cutter &&
    !node.city &&
    !(node.tree && cityTree(node.x, node.z)) &&
    unlockedGather(owner.profile, node.item) &&
    !(economy.fields[node.item].trade === 'fish' && swimming(owner.x, owner.z)) &&
    distance(owner, node) <= familiars.leash
  const canFight = (m) =>
    living(m) && !m.returning && m.level <= owner.level && distance(owner, m) <= familiars.leash
  const attack = tasks.attack && learned.includes(0)
  const gather = tasks.gather && learned.includes(1) && !pet.gather
  const task = pet.task
  if (
    task &&
    (task.attack ? attack && canFight(sim.mobs.get(task.id)) : gather && permitted(sim.nodes.get(task.id)))
  )
    return task
  const prey = sim.mobs.get(owner.auto)
  if (attack && canFight(prey)) return { id: prey.id, attack: true }
  if (!gather) return null
  let best = null,
    range = familiars.searchRadius
  for (const node of [...sim.fields, ...sim.nearbyTrees(pet)]) {
    const d = distance(pet, node)
    if (d >= range || !permitted(node) || !clearLine(pet, node, 0.86, 0.34)) continue
    range = d
    best = { id: node.id, elapsed: 0 }
  }
  return best
}

export function stepPet(sim, pet) {
  const owner = sim.players.get(pet.owner)
  if (!owner) return sim.pets.delete(pet.id)
  if (owner.instance) return
  if (!living(pet) || pet.dead) {
    pet.task = null
    act(pet, 'dead', 0)
    return
  }
  const stats = petStats(owner)
  pet.level = owner.level
  pet.swing = Math.max(0, pet.swing - dt)
  pet.gather = Math.max(0, pet.gather - dt)
  pet.action = Math.max(0, (pet.action || 0) - dt)
  const learned = owner.profile.petLearned
  const tasks = owner.profile.petTasks
  const gap = distance(pet, owner)
  const speed = Math.min(familiars.catchUpSpeed, stats.speed + Math.max(0, gap - familiars.follow) * 1.5)
  // Keep the owner's route around corners when a direct shortcut is blocked.
  const trail = (pet.trail ??= [])
  if (!trail.length || distance(owner, trail.at(-1)) > 0.55) {
    trail.push({ world: owner.world, x: owner.x, z: owner.z })
    if (trail.length > 128) trail.shift()
  }
  if (living(owner) && tasks.guard && learned.includes(4) && owner.recovery && owner.hp < owner.maxHp) {
    for (const m of sim.mobs.values())
      if (living(m) && m.aggro === owner.id && distance(pet, m) < 8) {
        m.aggro = pet.id
        break
      }
  }
  const task = (pet.task =
    owner.world !== 'plelan' && living(owner) && gap <= familiars.leash
      ? workTarget(sim, pet, owner, tasks, learned)
      : null)
  if (task) {
    const target = task.attack ? sim.mobs.get(task.id) : sim.nodes.get(task.id)
    face(pet, target)
    const reach = task.attack
      ? target.mega
        ? stats.range
        : target.boss
          ? 1.25
          : 0.91
      : target.tree
        ? 0.94
        : 0.57
    if (distance(pet, target) > reach || !clearLine(pet, target, task.attack ? 0 : reach)) {
      walk(pet, target, Math.max(speed, game.speed), reach * 0.9)
      if (pet.stuck > 2) {
        pet.task = null
        pet.gather = 2
      }
    } else if (task.attack) {
      if (!pet.swing) {
        act(pet, 'attack', game.attackDuration)
        pet.swing = stats.period
        hit(sim, pet, target, stats.damage)
      } else if (!pet.action) act(pet, 'idle', 0)
    } else {
      act(pet, 'gather', dt * 2)
      task.elapsed += dt
      if (task.elapsed >= familiars.gatherTime) {
        const count = learned.includes(3) ? 2 : 1
        const trade = economy.fields[target.item].trade
        pet.task = null
        pet.gather = familiars.gatherCooldown
        if (
          !target.hp ||
          !fitsBag(owner.profile, target.item, count) ||
          !fits(owner.profile.trades[trade], 1)
        )
          return
        target.hp = 0
        sim.regrowing.add(target)
        target.readyAt = sim.time + economy.regrowth
        addItem(owner.profile, target.item, count)
        owner.profile.trades[trade]++
        owner.profileDirty = true
        notify(sim, owner, pet.name + ' a récolté ' + target.name + '.', 'Familier')
      }
    }
    return
  }
  const dest = {
    world: owner.world,
    x: owner.x - Math.sin(owner.yaw) * familiars.follow,
    z: owner.z - Math.cos(owner.yaw) * familiars.follow,
  }
  if (!solid(dest.x, dest.z, 0.36, owner.world) && clearLine(pet, dest, 0, 0.36)) {
    trail.length = 0
    return walk(pet, dest, speed, 0.24)
  }
  const shortcut = trail.findLastIndex((point) => clearLine(pet, point, 0, 0.36))
  if (shortcut > 0) trail.splice(0, shortcut)
  walk(pet, trail[0], speed, trail.length === 1 ? 1.15 : 0.12)
}

function walk(pet, dest, speed, stop) {
  const d = distance(pet, dest)
  if (d <= stop) return act(pet, 'idle', 0)
  face(pet, dest)
  const step = Math.min(d - stop, speed * dt)
  move(pet, Math.sin(pet.yaw) * step, Math.cos(pet.yaw) * step)
  if (distance(pet, dest) > d - step * 0.1) {
    pet.stuck = (pet.stuck || 0) + dt
    const turn = pet.yaw + (pet.stuck < 1.5 ? 1 : -1) * 1.45
    move(pet, Math.sin(turn) * step, Math.cos(turn) * step)
  } else pet.stuck = 0
  pet.y = height(pet.x, pet.z, pet.world)
  if (!pet.action || pet.anim !== 'attack') act(pet, 'run', 0)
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
    if (p.pet && next === p.profile.familiar) return sim.error(p, 'Ce familier est déjà invoqué.')
    if (!p.profile.familiars.includes(next)) return sim.error(p, 'Familier indisponible.')
    const defaults = new Set(['Boule', ...Object.values(familiars.kinds).map((kind) => kind.name)])
    if (!p.profile.petName || (next !== p.profile.familiar && defaults.has(p.profile.petName)))
      p.profile.petName = familiars.kinds[next].name
    p.profile.familiar = next
    p.profile.petOut = true
    const pet = refreshPet(sim, p)
    pet.hp = pet.maxHp
    pet.dead = false
    movePetToInstance(sim, p)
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
    movePetToInstance(sim, p)
    notify(sim, p, pet.name + ' reprend des forces.', 'Familier')
  }
}
