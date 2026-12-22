import raid from '../config/raid.json' with {type:'json'}
// Marks are frozen when the wind-up starts, including the direction of a cleave.
export function threatened(p,cast){
  const spec=raid.attacks[cast.key]
  return cast.marks.some(({x,z})=>{
    const dx=p.x-x,dz=p.z-z,d=Math.hypot(dx,dz)
    if(d>spec.radius || d<(spec.inner||0))return false
    return !spec.arc || dx*Math.sin(cast.yaw)+dz*Math.cos(cast.yaw)>=d*Math.cos(spec.arc/2)
  })
}
