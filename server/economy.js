import { contribute } from './social.js'
import economy from '../config/economy.json' with { type: 'json' }
import equipment from '../config/equipment.json' with { type: 'json' }
import quests from '../config/quests.json' with { type: 'json' }
import { activeQuest, canLearn, rank } from '../shared/rules.js'
import { canLearnTrade, unlockedGather, unlockedRecipe } from '../shared/professions.js'
import { items } from '../shared/items.js'
import { living } from './data.js'
import { canInteract, cityTree } from '../shared/world.js'
import { addItem, grantXp, progress, notify } from './progression.js'
import { beginCut } from './woodcutting.js'
import { trade } from './market.js'
import { equip, unequip } from './gear.js'
import { familiarAction } from './familiars.js'

const { shops, recipes, fields } = economy
function practice(sim, p, key) {
  const xp = ++p.profile.trades[key]
  if (rank(xp) > rank(xp - 1)) notify(sim, p, economy.trades[key].name + ' · Rang ' + rank(xp) + ' atteint !')
}

export function gather(sim, p, node) {
  if (!living(p) || p.cast || p.charge || p.auto || p.gathering > 0) return sim.error(p, 'Vous êtes occupé.')
  if (node.city || (node.tree && cityTree(node.x, node.z)))
    return sim.error(p, 'Les arbres du village ne peuvent pas être coupés.')
  if (!unlockedGather(p.profile, node.item))
    return sim.error(p, 'Débloquez cette ressource dans l’arbre du métier (M).')
  if (!node.hp) return sim.error(p, 'Cette ressource doit repousser.')
  if (!canInteract(p, node)) return sim.error(p, 'Approchez-vous de la ressource.')
  return beginCut(sim, p, node)
}

export function harvest(sim, p, { node, bonus, quantity }) {
  const { item } = node,
    key = fields[item].trade
  const count = quantity + (rank(p.profile.trades[key]) > economy.ranks.length ? economy.masterBonus : 0)
  node.hp = 0
  sim.regrowing.add(node)
  node.readyAt = sim.time + economy.regrowth
  p.gathering = economy.gatherDelay
  addItem(p.profile, item, count)
  practice(sim, p, key)
  contribute(sim, p.guild, key)
  p.profileDirty = true
  const loot = count + ' × ' + items[item].name
  notify(sim, p, bonus ? 'Récolte de qualité · ' + loot + ' (bonus +' + bonus + ')' : 'Récolte · ' + loot)
}
function eat(sim, p, item) {
  const profile = p.profile,
    spec = typeof item === 'string' && Object.hasOwn(items, item) && items[item]
  if (!spec || !(profile.bag[item] > 0) || (!spec.heal && !spec.energy))
    return sim.error(p, 'Aliment indisponible.')
  if (p.foodUntil > sim.time) return sim.error(p, 'Patientez encore ' + Math.ceil(p.foodUntil - sim.time) + ' s.')
  const hp = Math.min(p.maxHp, p.hp + (spec.heal || 0)),
    energy = Math.min(p.maxResource, p.resource + (spec.energy || 0))
  if (hp === p.hp && energy === p.resource) return sim.error(p, 'Vos réserves sont déjà pleines.')
  p.foodUntil = sim.time + economy.foodDelay
  p.hp = hp
  p.resource = energy
  addItem(profile, item, -1)
  p.profileDirty = true
  notify(sim, p, spec.name + ' consommé.')
}

export function action(sim, p, msg) {
  if (!living(p)) return
  const { action, item, target, index } = msg
  const profile = p.profile,
    { bag, learned } = profile
  const spec = typeof item === 'string' && Object.hasOwn(items, item) && items[item]
  const error = (text) => sim.error(p, text)
  if (action === 'learn') {
    if (!canLearn(p.level, learned, index)) return error('Talent indisponible.')
    learned.push(index)
    notify(sim, p, 'Talent appris.')
  } else if (action === 'learnTrade') {
    if (!canLearnTrade(profile, msg.trade, index)) return error('Talent de métier indisponible.')
    profile.skills[msg.trade].push(index)
    notify(sim, p, 'Métier · talent appris.')
  } else if (action === 'equip') return equip(sim, p, item)
  else if (action === 'unequip') return unequip(sim, p, msg.slot)
  else if (action === 'bind') {
    if (item && (!spec || (!spec.heal && !spec.energy) || !(bag[item] > 0)))
      return error('Choisissez un consommable de votre sac.')
    profile.consumable = item || null
    notify(sim, p, item ? items[item].name + ' assigné à la barre.' : 'Consommable retiré.')
  } else if (action === 'use') {
    const id = profile.consumable
    if (!id) return error('Aucun consommable assigné.')
    return eat(sim, p, id)
  } else if (['rename', 'summon', 'dismiss', 'petTask', 'learnPet', 'revivePet'].includes(action)) {
    familiarAction(sim, p, msg)
  } else if (action === 'eat') {
    eat(sim, p, item)
  } else {
    const station = sim.stations.get(target)
    const npc = action === 'craft' || action === 'forge' ? station : sim.npcs.get(target)
    if (!npc || !canInteract(p, npc))
      return error(action === 'craft' || action === 'forge' ? 'Approchez-vous du bon atelier.' : 'Approchez-vous du marchand.')
    if (action === 'claim') {
      const q = Number.isInteger(index) && quests[index]
      if (!q || q.npc !== target || !activeQuest(profile.quests, index) || profile.quests[index] !== q.count)
        return error('Quête indisponible.')
      profile.quests[index] = -1
      profile.gold += q.gold
      notify(sim, p, q.name + ' · +' + q.gold + ' or')
      grantXp(sim, p, q.xp)
    } else if (action === 'craft' || action === 'forge') {
      const recipe = spec && (recipes[item] || equipment.recipes[item])
      const tradeKey = recipe?.trade
      if (!recipe || (station.trade !== tradeKey && !(action === 'forge' && station.trade === 'mine')))
        return error('Recette indisponible.')
      if (recipes[item] && !unlockedRecipe(profile, item)) return error('Recette verrouillée dans le métier.')
      if (equipment.recipes[item] && rank(profile.trades.mine) < recipe.rank)
        return error('Rang de mineur insuffisant.')
      if (recipes[item] && rank(profile.trades[recipe.trade]) < recipe.rank) return error('Recette indisponible.')
      const cost = Object.entries(recipe.cost)
      if (!cost.every(([key, n]) => bag[key] >= n)) return error('Ingrédients insuffisants.')
      for (const [key, n] of cost) addItem(profile, key, -n)
      addItem(profile, item, 1)
      practice(sim, p, recipes[item] ? recipe.trade : 'mine')
      notify(sim, p, 'Fabrication · ' + spec.name)
      progress(sim, p, 'craft', item)
      if (recipe.trade === 'farm') contribute(sim, p.guild, 'cook')
    } else if (action === 'sell' || action === 'buy') {
      if (!spec || spec.npc !== target) return error('Adressez-vous au spécialiste.')
      if (action === 'sell') {
        if (!bag[item]) return error('Objet absent du sac.')
        addItem(profile, item, -1)
        profile.gold += spec.value
      } else {
        const price = spec.value * economy.shopMarkup
        if (!shops[target].stock.includes(item) || profile.gold < price) return error('Achat impossible.')
        profile.gold -= price
        addItem(profile, item, 1)
      }
      notify(sim, p, (action === 'sell' ? 'Vente · ' : 'Achat · ') + spec.name)
    } else if (target === 'n2') {
      if (action !== 'reset') return trade(sim, p, msg)
      if (p.cast || p.charge || p.recovery || p.sprint) return error('Attendez la fin du combat.')
      profile.learned = []
      notify(sim, p, 'Points de talent récupérés.')
    } else return
  }
  p.profileDirty = true
}
