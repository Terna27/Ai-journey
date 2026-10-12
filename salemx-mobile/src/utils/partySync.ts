import type { ListeningParty } from '../api/listeningParties';
// Snapshot positions are already advanced to server_time. Half of RTT estimates its age.
export function partyTargetSeconds(state:ListeningParty,roundTripMS:number,ageMS=0){
 const latency=Math.min(2000,Math.max(0,roundTripMS)/2);
 return Math.max(0,(state.position_ms+(state.is_playing?latency+Math.max(0,ageMS):0))/1000);
}
export function shouldApplyPartySnapshot(previous:ListeningParty|null,incoming:ListeningParty){
 return !previous||previous.id!==incoming.id||incoming.revision>previous.revision||incoming.revision===previous.revision&&Date.parse(incoming.server_time)>=Date.parse(previous.server_time);
}
