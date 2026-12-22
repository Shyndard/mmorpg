import rules from '../config/social.json' with { type: 'json' }
export const guildRank = (renown) => rules.ranks.filter((rank) => renown >= rank.renown).length
export const role = (team, id) =>
  team.leader === id ? 'Chef' : team.officers.has(id) ? 'Officier' : 'Membre'
