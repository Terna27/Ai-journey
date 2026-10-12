export function crossfadeGains(progress:number){const value=Math.max(0,Math.min(1,progress));return {outgoing:Math.cos(value*Math.PI/2),incoming:Math.sin(value*Math.PI/2)}}
export function crossfadeDuration(setting:number,remaining:number,nextDuration:number){return Math.max(0,Math.min(setting,remaining,nextDuration>0?nextDuration/2:setting))}
export function validCrossfadeSeconds(value:number){return Number.isFinite(value)&&value>=0&&value<=12?Math.round(value):0}
