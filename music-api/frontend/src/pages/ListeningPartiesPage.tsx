import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import { APIError, getMusic } from '../lib/api';
import { partyRequest, type PartyCommand, type PartySnapshot } from '../lib/listeningParties';
import type { Music } from '../types/music';
import './ListeningPartiesPage.css';

const errorText = (e: unknown) => e instanceof Error ? e.message : 'Could not contact the party.';
const clock = (s: number) => `${Math.floor(Math.max(s,0)/60)}:${String(Math.floor(Math.max(s,0)%60)).padStart(2,'0')}`;
export default function ListeningPartiesPage() {
 const { user } = useAuth();
 const player = usePlayer();
 const [params,setParams] = useSearchParams();
 const [name,setName] = useState('Our listening party');
 const [invite,setInvite] = useState(params.get('code') ?? '');
 const [code,setCode] = useState('');
 const [snapshot,setSnapshot] = useState<PartySnapshot | null>(null);
 const [enabled,setEnabled] = useState(false);
 const [busy,setBusy] = useState(false);
 const [error,setError] = useState('');
 const [notice,setNotice] = useState('');
 const [text,setText] = useState('');
 const [search,setSearch] = useState('');
 const [catalog,setCatalog] = useState<Music[]>([]);
 const latest = useRef<{ data: PartySnapshot; received: number } | null>(null);
 const alive = useRef(true);
 const enabledRef = useRef(enabled); enabledRef.current=enabled;
 const codeRef = useRef(code); codeRef.current=code;
 const serial = useRef<Promise<unknown>>(Promise.resolve());
 const playerRef=useRef(player);playerRef.current=player;
 const endHandled=useRef(player.partyEndedCount);
 const chatRef=useRef<HTMLDivElement>(null);
 const host = snapshot?.party.host_id === user?.id;
 const accept = useCallback((data: PartySnapshot, rtt: number) => {
  if (!alive.current) return;
  latest.current={data:{...data,position:data.position+(data.party.playing?rtt/2000:0)},received:performance.now()};
  setSnapshot(data);
  if (data.party.closed) { enabledRef.current=false;setEnabled(false);playerRef.current.setPartyMode(false);setCode('');setNotice('The host ended this party.'); }
 }, []);
 // One ordered request stream prevents old polling responses from undoing commands.
 const call = useCallback((path: string, method='GET', body?: object) => {
  const job = serial.current.catch(()=>{}).then(async()=>{
   if (!alive.current) throw new Error('Party page closed.');
   const start=performance.now();
   const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),10000);
   try { const data=await partyRequest(path,method,body,controller.signal);accept(data,performance.now()-start);return data; }
   finally {window.clearTimeout(timeout)}
  });
  serial.current=job;return job;
 }, [accept]);
 const send = useCallback(async (command: PartyCommand) => {
  const activeCode=codeRef.current;if (!activeCode) return;
  // Read the revision when this request reaches the front of the stream.
  const job=serial.current.catch(()=>{}).then(async()=>{
   if (!alive.current || codeRef.current!==activeCode) return;
   const revision=latest.current?.data.party.revision ?? 0;
   const start=performance.now();const controller=new AbortController();const timeout=window.setTimeout(()=>controller.abort(),10000);
   try { const data=await partyRequest(`/${activeCode}/commands`,'POST',{...command,revision},controller.signal);accept(data,performance.now()-start); }
   finally { window.clearTimeout(timeout) }
  });
  serial.current=job;await job;
 },[accept]);
 const run = async (work:()=>Promise<unknown>) => {
  setBusy(true);setError('');
  try {await work()} catch(e) {if(alive.current) setError(errorText(e))} finally {if(alive.current) setBusy(false)}
 };
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 useEffect(()=>{
  let cancelled=false;
  void getMusic().then(tracks=>{if(!cancelled)setCatalog(tracks.filter(t=>Boolean(t.audio_url)))}).catch(e=>{if(!cancelled)setError(errorText(e))});
  return()=>{cancelled=true};
 },[]);
 useEffect(()=>{
  if(!code)return;
  playerRef.current.setPartyMode(true);
  let stopped=false;
  let timer:number|undefined;
  const poll=async()=>{
   try {await call(`/${code}`);if(!stopped)setError('')}
   catch(e) {
    if(stopped)return;
    setError(errorText(e));
    if(e instanceof APIError && (e.status===404||e.status===403||e.status===401)) {
     setCode('');setEnabled(false);playerRef.current.setPartyMode(false);return;
    }
   }
   if(!stopped)timer=window.setTimeout(poll,1000);
  };
  timer=window.setTimeout(poll,1000);
  const sync=window.setInterval(()=>{
   const value=latest.current;if(!value)return;
   const elapsed=(performance.now()-value.received)/1000;
   const p=value.data.party;
   playerRef.current.syncPartyPlayback(value.data.tracks,p.index,enabledRef.current&&p.playing&&elapsed<8,value.data.position+(p.playing?elapsed:0));
  },250);
  return()=>{stopped=true;window.clearTimeout(timer);window.clearInterval(sync);playerRef.current.setPartyMode(false)};
 },[code,call]);
 useEffect(()=>{
  if(player.partyEndedCount===endHandled.current)return;
  endHandled.current=player.partyEndedCount;
  if(host&&code) void send({action:'next'}).catch(e=>setError(errorText(e)));
 },[player.partyEndedCount,host,code,send]);
 useEffect(()=>{chatRef.current?.scrollTo({top:chatRef.current.scrollHeight,behavior:'smooth'})},[snapshot?.party.messages.length,snapshot?.party.messages.at(-1)?.id]);
 const enter=async(create:boolean)=>{
  const raw=invite.trim();let joinCode=raw;
  try {joinCode=new URL(raw).searchParams.get('code')??raw}catch{/* Raw invite code. */}
  joinCode=joinCode.toLowerCase();
  if(!create&&!/^[a-f0-9]{24}$/.test(joinCode))throw new Error('Paste a valid party invite link or code.');
  const data=await call(create?'':`/${joinCode}/join`,'POST',create?{name}:undefined);
  if(!alive.current)return;
  setCode(data.party.code);setParams({code:data.party.code},{replace:true});setNotice('Joined. Tap Enable audio to listen.');
 };
 const enableAudio=()=>{
  enabledRef.current=true;setEnabled(true);setNotice('Audio enabled.');
  const value=latest.current;if(value) {
   const p=value.data.party;player.setPartyMode(true);
   player.syncPartyPlayback(value.data.tracks,p.index,p.playing,value.data.position+(p.playing?(performance.now()-value.received)/1000:0));
  }
 };
 const leave=async()=>{await send({action:'leave'});if(!alive.current)return;setCode('');setSnapshot(null);latest.current=null;setEnabled(false);setParams({},{replace:true});player.setPartyMode(false);player.stopPlayback()};
 const p=snapshot?.party;
 const current=snapshot?.tracks[p?.index ?? -1];
 const songs=catalog.filter(t=>`${t.song_title} ${t.artist_name}`.toLowerCase().includes(search.toLowerCase())).slice(0,50);
 return <main className="party-page">
  <header className="party-header"><div><p className="party-eyebrow">LISTEN TOGETHER</p><h1>Listening Parties</h1><p>One queue. Your friends. The same moment.</p></div>{code&&<button disabled={busy} onClick={()=>void run(leave)}>{host?'End party':'Leave party'}</button>}</header>
  {error&&<p className="party-alert" role="alert">{error}</p>}
  {notice&&<p className="party-notice" role="status">{notice}</p>}
  {!code?<div className="party-columns">
   <section className="party-panel"><h2>Host a party</h2><p>Choose the songs and control playback for everyone.</p><form onSubmit={e=>{e.preventDefault();void run(()=>enter(true))}}><label>Party name<input value={name} maxLength={80} onChange={e=>setName(e.target.value)} required /></label><button disabled={busy}>Create party</button></form></section>
   <section className="party-panel"><h2>Join friends</h2><p>Ask the host for their invite link or code.</p><form onSubmit={e=>{e.preventDefault();void run(()=>enter(false))}}><label>Invite link or code<input value={invite} onChange={e=>setInvite(e.target.value)} required /></label><button disabled={busy}>Join party</button></form></section>
  </div>:p&&<>
   <section className="party-panel party-invite"><div><h2>{p.name}</h2><p>{host?'You are hosting.':'The host controls playback.'} {p.members.length} participants</p></div><button onClick={()=>void run(async()=>{await navigator.clipboard.writeText(`${window.location.origin}/listening-parties?code=${p.code}`);setNotice('Invite link copied.')})}>Copy invite link</button><details><summary>Show invite code</summary><code>{p.code}</code></details></section>
   <div className="party-columns party-room">
    <div>
     <section className="party-panel party-now"><div className="party-track">{current?.image_url&&<img src={current.image_url} alt=""/>}<div><p className="party-eyebrow">NOW PLAYING</p><h2>{current?.song_title??'Add the first song'}</h2><p>{current?.artist_name??'Your shared queue starts here.'}</p></div></div>
      <p>{p.playing?'Playing':'Paused'} · {clock(player.currentTime)} / {clock(player.duration)}</p>
      <div className="party-buttons"><button onClick={enableAudio}>{enabled?'Retry / enable audio':'Enable audio'}</button>{enabled&&<button onClick={()=>{enabledRef.current=false;setEnabled(false)}}>Mute locally</button>}{host&&<><button disabled={busy||!enabled||!current?.audio_url} onClick={()=>void run(()=>send({action:p.playing?'pause':'play'}))}>{p.playing?'Pause':'Play'}</button><button disabled={busy||p.index<0} onClick={()=>void run(()=>send({action:'next'}))}>Next song</button></>}</div>
      {player.playbackError&&<p role="alert">{player.playbackError}</p>}
      {host&&<label>Seek<input aria-label="Seek in song" type="range" min="0" max={player.duration||0} step="1" value={Math.min(player.currentTime,player.duration||0)} disabled={busy||!player.duration} onChange={e=>void run(()=>send({action:'seek',position:Number(e.target.value)}))}/></label>}
      <p className="party-help">Use these party controls while connected. Leaving this page stops party playback. If the host stays disconnected for 90 seconds, the room expires.</p>
     </section>
     <section className="party-panel"><h2>Shared queue</h2>{!p.queue.length&&<p>No songs yet.</p>}<ol className="party-queue">{snapshot.tracks.map((t,i)=><li key={`${i}:${t.id}`} className={i===p.index?'party-current':''}><span>{t.song_title}<small>{t.artist_name}</small></span>{host&&<><button disabled={busy||!t.audio_url} onClick={()=>void run(()=>send({action:'select',index:i}))}>Play</button><button disabled={busy} aria-label={`Remove ${t.song_title}`} onClick={()=>void run(()=>send({action:'remove',index:i}))}>Remove</button></>}</li>)}</ol>
      {host&&<><h3>Add music</h3><label>Search loaded songs<input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Song or artist"/></label><div className="party-catalog">{songs.map(t=><div className="party-song" key={t.id}><span>{t.song_title}<small>{t.artist_name}</small></span><button disabled={busy||p.queue.length>=200} onClick={()=>void run(()=>send({action:'add',track_id:t.id}))}>Add</button></div>)}</div></>}
     </section>
    </div>
    <aside>
     <section className="party-panel"><h2>Participants</h2><ul className="party-members">{p.members.map(m=><li key={m.user_id}>{m.name}{m.user_id===p.host_id&&<span>Host</span>}</li>)}</ul></section>
     <section className="party-panel"><h2>Party chat</h2><div className="party-chat" ref={chatRef} aria-label="Party messages">{p.messages.map(m=><p key={m.id}><strong>{m.name}</strong><span className={m.reaction?'party-reaction':''}>{m.text}</span></p>)}</div><div className="party-buttons">{['❤️','🔥','👏','🎉'].map(emoji=><button key={emoji} aria-label={`React ${emoji}`} disabled={busy} onClick={()=>void run(()=>send({action:'reaction',text:emoji}))}>{emoji}</button>)}</div><form onSubmit={e=>{e.preventDefault();void run(async()=>{await send({action:'chat',text});setText('')})}}><label>Message<input value={text} maxLength={500} onChange={e=>setText(e.target.value)} placeholder="Say something…" required /></label><button disabled={busy||!text.trim()}>Send</button></form></section>
    </aside>
   </div>
  </>}
 </main>;
}
