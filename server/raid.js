import raid from '../config/raid.json' with {type:'json'}
import {threatened} from '../shared/raid.js'
import {act,dt,living,distance,face} from './data.js'
import {hit} from './combat.js'

export function awaken(m){
  Object.assign(m,{mega:true,level:raid.level,name:raid.name,hp:raid.hp,maxHp:raid.hp,phase:0,turn:0,pattern:null,aggro:null,swing:0,yaw:Math.PI})
  m.participants.clear()
  act(m,'idle',0)
}

export function stepRaid(sim,m){
  if(!living(m)){
    m.respawn-=dt
    if(m.respawn<=0)awaken(m)
    return
  }
  const nearby=[...sim.players.values()].filter(p=>living(p)&&distance(p,m)<=raid.radius)
  if(!m.aggro){
    const pull=nearby[0]
    if(!pull)return
    m.aggro=pull.id
  }
  const target=nearby.find(p=>p.id===m.aggro)||nearby.find(p=>m.participants.has(p.id))
  if(!target)return awaken(m)
  m.aggro=target.id
  if(m.pattern){
    const cast=m.pattern
    cast.left-=dt
    if(cast.left>0)return
    const phase=raid.phases[m.phase]
    sim.emit({op:'impact',id:m.id,key:cast.key,marks:cast.marks,yaw:cast.yaw},m)
    for(const p of nearby)if(threatened(p,cast))hit(sim,m,p,raid.attacks[cast.key].damage*phase.power)
    m.pattern=null
    m.swing=phase.rest
    act(m,'attack',0.55)
    return
  }
  const phase=raid.phases.findLastIndex(q=>m.hp<=m.maxHp*q.threshold)
  if(phase!==m.phase){
    m.phase=phase
    m.turn=0
    m.swing=1.3
    sim.emit({op:'eruption',id:m.id},m)
    act(m,'cast',m.swing)
  }
  m.action=Math.max(0,m.action-dt)
  if(!m.action)act(m,'idle',0)
  m.swing=Math.max(0,m.swing-dt)
  if(m.swing)return
  face(m,target)
  const spec=raid.phases[m.phase]
  const key=spec.pattern[m.turn++%spec.pattern.length]
  const marks=(key==='stars'?nearby:[m]).map(({x,z})=>({x,z}))
  const duration=raid.attacks[key].duration/spec.speed
  m.pattern={key,marks,yaw:m.yaw,duration,left:duration}
  act(m,'cast',duration)
}
