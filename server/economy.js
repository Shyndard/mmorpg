import { fits, fitsBag } from './balances.js'
import world from '../config/world.json' with { type: 'json' }
import social from '../config/social.json' with { type: 'json' }
import rewards from '../config/rewards.json' with { type: 'json' }
import { recordCatch } from './fishing.js'
import { contribute } from './social.js'
import economy from '../config/economy.json' with { type: 'json' }
import equipment from '../config/equipment.json' with { type: 'json' }
import { hasMount, mounts } from '../shared/mounts.js'
import quests from '../config/quests.json' with { type: 'json' }
import game from '../config/game.json' with { type: 'json' }
import { activeQuest, canLearn, rank } from '../shared/rules.js'
import { knownTrade, canLearnTrade, unlockedGather, unlockedRecipe } from '../shared/professions.js'
import { items, rarity } from '../shared/items.js'
import { living, travelDelay } from './data.js'
import { canInteract, cityTree, swimming, places, height, blocked } from '../shared/world.js'
import { addItem, grantXp, progress, notify, useActivity } from './progression.js'
import { beginCut } from './woodcutting.js'
import { trade } from './market.js'
import { equip, unequip } from './gear.js'
import { nearRelay, relays } from '../shared/geography.js'
import { movePetToInstance, familiarAction } from './familiars.js'

const { shops, recipes, fields } = economy
// Price data is static. Compute floor(value * share) exactly once in integer units.
const [whole, fraction = ''] = String(social.salesShare).split('.')
const numerator = BigInt(whole + fraction),
  denominator = 10n ** BigInt(fraction.length)
const commissions = Object.fromEntries(
  Object.entries(items).map(([id, spec]) => [
    id,
    Math.max(1, Number((BigInt(spec.value ?? 0) * numerator) / denominator)),
  ]),
)

function practice(sim, p, key, amount = 1) {
  const xp = (p.profile.trades[key] += amount)
  if (rank(xp) > rank(xp - amount))
    notify(sim, p, economy.trades[key].name + ' · Rang ' + rank(xp) + ' atteint !', 'Métier')
}

export function gather(sim, p, node) {
  if (!living(p) || p.cast || p.charge || p.auto || p.gathering > 0) return sim.error(p, 'Vous êtes occupé.')
  if (node.city || (node.tree && cityTree(node.x, node.z)))
    return sim.error(p, 'Les arbres du village ne peuvent pas être coupés.')
  if (!unlockedGather(p.profile, node.item))
    return sim.error(p, 'Débloquez cette ressource dans l’arbre du métier (M).')
  if (!node.hp) return sim.error(p, 'Cette ressource doit repousser.')
  if (fields[node.item].trade === 'fish' && swimming(p.x, p.z))
    return sim.error(p, 'Sortez de l’eau pour pêcher depuis la berge.')
  if (!canInteract(p, node)) return sim.error(p, 'Approchez-vous de la ressource.')
  return beginCut(sim, p, node)
}

export function harvest(sim, p, { node, bonus, quantity, gold }) {
  const { item } = node,
    key = fields[item].trade
  const count = quantity + (rank(p.profile.trades[key]) === rank(Infinity) ? economy.masterBonus : 0)
  if (!node.hp || !Number.isSafeInteger(quantity) || quantity <= 0) return
  if (!fitsBag(p.profile, item, count) || !fits(p.profile.trades[key], 1))
    return sim.error(p, 'Capacité de récolte atteinte.')
  if (key === 'fish' && !recordCatch(sim, p, item, gold)) return
  node.hp = 0
  sim.regrowing.add(node)
  node.readyAt = sim.time + economy.regrowth
  p.gathering = economy.gatherDelay
  addItem(p.profile, item, count)
  practice(sim, p, key)
  contribute(sim, p.guild, key)
  p.profileDirty = true
  const loot = count + ' × ' + items[item].name
  notify(
    sim,
    p,
    bonus ? 'Récolte de qualité · ' + loot + ' (bonus +' + bonus + ')' : 'Récolte · ' + loot,
    'Récolte',
  )
}
function eat(sim, p, item) {
  const profile = p.profile,
    spec = typeof item === 'string' && Object.hasOwn(items, item) && items[item]
  if (!spec || spec.slot || !(profile.bag[item] > 0) || (!spec.heal && !spec.energy))
    return sim.error(p, 'Aliment indisponible.')
  if (p.foodUntil > sim.time)
    return sim.error(p, 'Patientez encore ' + Math.ceil(p.foodUntil - sim.time) + ' s.')
  const hp = Math.min(p.maxHp, p.hp + (spec.heal || 0)),
    energy = Math.min(p.maxResource, p.resource + (spec.energy || 0))
  if (hp === p.hp && energy === p.resource) return sim.error(p, 'Vos réserves sont déjà pleines.')
  p.foodUntil = sim.time + economy.foodDelay
  p.hp = hp
  p.resource = energy
  addItem(profile, item, -1)
  p.profileDirty = true
  notify(sim, p, spec.name + ' consommé.', 'Sac')
}

export function action(sim, p, msg) {
  if (!living(p)) return
  const { action, item, target, index } = msg
  const profile = p.profile,
    { bag, learned } = profile
  const spec = typeof item === 'string' && Object.hasOwn(items, item) && items[item]
  const error = (text) => sim.error(p, text)
  if (action === 'activity') return useActivity(sim, p, index, msg.slot)
  if (action === 'travel') {
    const from = nearRelay(p)
    if (
      from < 0 ||
      !Number.isInteger(index) ||
      !relays[index] ||
      !profile.relays.includes(index) ||
      index === from
    )
      return error('Rejoignez un relais et choisissez une destination découverte.')
    if (p.noclip || travelDelay(p, sim.time) || p.cast || p.auto || p.charge || p.cut || p.vy)
      return error('Patientez hors combat avant de voyager.')
    const { x, z, place } = relays[index]
    if (blocked(x + 2, z)) return error('Ce relais est inaccessible.')
    Object.assign(p, {
      x: x + 2,
      z,
      y: height(x + 2, z),
      yaw: Math.PI,
      input: null,
      jump: false,
      travelAt: sim.time + world.travelCooldown,
    })
    movePetToInstance(sim, p)
    notify(sim, p, 'Arrivée · ' + places[place].name, 'Voyage')
  } else if (action === 'bait') {
    if (typeof msg.on !== 'boolean') return
    profile.fishing.useBait = msg.on
  } else if (action === 'scale') {
    if (
      !spec ||
      !item.startsWith('catch_') ||
      !bag[item] ||
      !fitsBag(profile, 'scale', rarity(item)) ||
      ![...sim.stations.values()].some((s) => s.trade === 'fish' && canInteract(p, s))
    )
      return error('Apportez un spécimen au ponton.')
    addItem(profile, item, -1)
    addItem(profile, 'scale', rarity(item))
    notify(sim, p, 'Écailles irisées × ' + rarity(item), 'Métier')
  } else if (action === 'salvage') {
    const forge = [...sim.stations.values()].find((s) => s.trade === 'mine' && canInteract(p, s))
    if (!spec?.slot || !bag[item] || !forge) return error('Apportez la pièce à l’enclume.')
    const amount = rewards.salvage[rarity(item)]
    if (!fitsBag(profile, 'scrap', amount)) return error('Sac plein.')
    addItem(profile, item, -1)
    addItem(profile, 'scrap', amount)
    notify(sim, p, 'Recyclage · ' + amount + ' × Fragment forgé', 'Forge')
  } else if (action === 'learn') {
    if (!canLearn(p.level, learned, index)) return error('Talent indisponible.')
    learned.push(index)
    notify(sim, p, 'Talent appris.', 'Talent')
  } else if (action === 'learnTrade') {
    if (!canLearnTrade(profile, msg.trade, index)) return error('Talent de métier indisponible.')
    profile.skills[msg.trade].push(index)
    notify(sim, p, 'Métier · talent appris.', 'Métier')
  } else if (action === 'equip') return equip(sim, p, item)
  else if (action === 'unequip') return unequip(sim, p, msg.slot)
  else if (action === 'bind') {
    if (item && (!spec || spec.slot || (!spec.heal && !spec.energy) || !(bag[item] > 0)))
      return error('Choisissez un consommable de votre sac.')
    profile.consumable = item || null
    notify(sim, p, item ? items[item].name + ' assigné à la barre.' : 'Consommable retiré.', 'Sac')
  } else if (action === 'use') {
    const id = profile.consumable
    if (!id) return error('Aucun consommable assigné.')
    return eat(sim, p, id)
  } else if (['rename', 'summon', 'dismiss', 'petTask', 'learnPet', 'revivePet'].includes(action)) {
    if (p.instance) return error('Retrouvez votre familier à la sortie de l’instance.')
    familiarAction(sim, p, msg)
  } else if (action === 'eat') {
    eat(sim, p, item)
  } else {
    const station = sim.stations.get(target)
    const npc = action === 'craft' || action === 'forge' ? station : sim.npcs.get(target)
    if (!npc || !canInteract(p, npc))
      return error(
        action === 'craft' || action === 'forge'
          ? 'Approchez-vous du bon atelier.'
          : 'Approchez-vous du marchand.',
      )
    if (action === 'claim') {
      const q = Number.isInteger(index) && quests[index]
      if (
        !q ||
        q.npc !== target ||
        !fits(profile.gold, q.gold) ||
        !activeQuest(profile.quests, index, p.level, profile.repeatAt) ||
        profile.quests[index] !== q.count
      )
        return error('Quête indisponible.')
      profile.quests[index] = q.repeat ? 0 : -1
      if (q.repeat) {
        profile.repeats[index] = (profile.repeats[index] || 0) + 1
        profile.repeatAt[index] = Date.now() + game.repeatQuestDelay * 1000
      }
      profile.gold += q.gold
      notify(sim, p, q.name + ' · +' + q.gold + ' or', 'Quête')
      grantXp(sim, p, q.xp)
      if (q.mount) {
        const reward = mounts.find((m) => m.id === q.mount)
        if (reward && hasMount(p, profile, reward.index))
          notify(sim, p, reward.name + ' · Monture obtenue ! H pour la découvrir, R pour monter.', 'Monture')
      }
    } else if (action === 'craft' || action === 'forge') {
      const forge = action === 'forge'
      const recipe = spec && (forge ? equipment.recipes : recipes)[item]
      const quantity = msg.quantity === undefined ? 1 : msg.quantity
      if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > economy.maxQuantity)
        return error('Quantité invalide.')
      if (!recipe || station.trade !== recipe.trade || rank(profile.trades[recipe.trade]) < recipe.rank)
        return error('Recette indisponible.')
      if (!forge && !unlockedRecipe(profile, item)) return error('Recette verrouillée dans le métier.')
      const cost = Object.entries(recipe.cost)
      const produced = quantity * (item === 'bait' && knownTrade(profile, 'fish').includes(4) ? 2 : 1)
      if (!fits(profile.trades[recipe.trade], quantity) || !fitsBag(profile, item, produced))
        return error('Sac plein.')
      if (!cost.every(([key, n]) => fitsBag(profile, key, -n * quantity)))
        return error('Ingrédients insuffisants.')
      for (const [key, n] of cost) addItem(profile, key, -n * quantity)
      addItem(profile, item, produced)
      practice(sim, p, recipe.trade, quantity)
      notify(sim, p, 'Fabrication · ' + spec.name + (produced > 1 ? ' × ' + produced : ''), 'Fabrication')
      for (let i = 0; i < quantity; i++) {
        progress(sim, p, 'craft', item)
        contribute(sim, p.guild, 'craft')
        if (forge) contribute(sim, p.guild, 'forge')
        if (recipe.trade === 'farm') contribute(sim, p.guild, 'cook')
      }
    } else if (action === 'sell' || action === 'buy') {
      if (!spec || spec.npc !== (shops[target]?.branch ?? target))
        return error('Adressez-vous au spécialiste.')
      if (action === 'sell') {
        const share = commissions[item]
        if (
          !fitsBag(profile, item, -1) ||
          !fits(profile.gold, spec.value) ||
          (p.guild && (!fits(p.guild.gold, share) || !fits(p.guild.commissions, share)))
        )
          return error('Vente impossible.')
        addItem(profile, item, -1)
        profile.gold += spec.value
        if (p.guild) {
          p.guild.gold += share
          p.guild.commissions += share
        }
      } else {
        const price = spec.value * economy.shopMarkup
        if (
          !shops[target]?.stock?.includes(item) ||
          !fits(profile.gold, -price) ||
          !fitsBag(profile, item, 1)
        )
          return error('Achat impossible.')
        profile.gold -= price
        addItem(profile, item, 1)
      }
      notify(sim, p, (action === 'sell' ? 'Vente · ' : 'Achat · ') + spec.name, 'Commerce')
    } else if ((shops[target]?.branch ?? target) === 'n2') {
      if (action !== 'reset') return trade(sim, p, msg)
      if (p.cast || p.charge || p.recovery || p.sprint) return error('Attendez la fin du combat.')
      profile.learned = []
      notify(sim, p, 'Points de talent récupérés.', 'Talent')
    } else return
  }
  p.profileDirty = true
}
