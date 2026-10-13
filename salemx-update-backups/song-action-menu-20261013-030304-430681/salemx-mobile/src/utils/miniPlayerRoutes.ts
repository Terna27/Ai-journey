const immersive=new Set(['NowPlaying','ListeningParty','MusicTrivia','LiveRoom','StartLive','Reels','CreateReel','MyReels','LoginGate']);
export function showMiniPlayer(route:string,tab:string,party:boolean,keyboard:boolean){return !party&&!keyboard&&!immersive.has(route)&&!(route==='MainTabs'&&tab==='GoLive')}
