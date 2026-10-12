package services

import (
 "errors"
 "math"
 "strings"
 "unicode/utf8"
 "music-api/internal/models"
)
var ErrPartyMissing = errors.New("party not found or expired")
var ErrPartyForbidden = errors.New("join the party first; only the host can control playback")
var ErrPartyInvalid = errors.New("invalid party command")
var ErrPartyConflict = errors.New("party changed; try again")
var ErrPartyRate = errors.New("please wait before sending another message")

func PartyPosition(p *models.ListeningParty, now int64) float64 {
 pos := p.Position
 if p.Playing { pos += math.Max(0, float64(now-p.AnchorMS)/1000) }
 return pos
}
// ApplyPartyCommand is transport-independent and tested without a database.
func ApplyPartyCommand(p *models.ListeningParty, userID int, name string, c models.PartyCommand, now int64) error {
 if p.Closed { return ErrPartyMissing }
 hostSeen := int64(0)
 for _, m := range p.Members { if m.UserID == p.HostID { hostSeen = m.SeenMS } }
 if now-hostSeen > 90000 { return ErrPartyMissing }
 member := -1
 for i := range p.Members { if p.Members[i].UserID == userID { member = i } }
 if c.Action == "join" {
  if member < 0 {
   // Remove inactive guests before enforcing the room size limit.
   active := p.Members[:0]
   for _, m := range p.Members { if m.UserID == p.HostID || now-m.SeenMS < 45000 { active = append(active,m) } }
   p.Members = active
   if len(p.Members) >= 50 { return ErrPartyInvalid }
   p.Members = append(p.Members, models.PartyMember{UserID:userID,Name:name,SeenMS:now})
  } else { p.Members[member].SeenMS = now }
  return nil
 }
 if member < 0 { return ErrPartyForbidden }
 if c.Action == "state" { p.Members[member].SeenMS = now; return nil }
 if c.Action == "leave" {
  if userID == p.HostID { p.Closed=true; p.Playing=false } else { p.Members=append(p.Members[:member],p.Members[member+1:]...) }
  return nil
 }
 if c.Action == "chat" || c.Action == "reaction" {
  text := strings.TrimSpace(c.Text)
  if text == "" || utf8.RuneCountInString(text)>500 { return ErrPartyInvalid }
  if c.Action == "reaction" && text!="❤️" && text!="🔥" && text!="👏" && text!="🎉" { return ErrPartyInvalid }
  if now-p.Members[member].LastMessageMS < 750 { return ErrPartyRate }
  p.Members[member].LastMessageMS=now
  id := int64(1)
  if n:=len(p.Messages); n>0 { id=p.Messages[n-1].ID+1 }
  p.Messages=append(p.Messages,models.PartyMessage{ID:id,UserID:userID,Name:name,Text:text,Reaction:c.Action=="reaction",SentMS:now})
  if len(p.Messages)>100 { p.Messages=p.Messages[len(p.Messages)-100:] }
  return nil
 }
 if userID != p.HostID { return ErrPartyForbidden }
 if c.Revision != p.Revision { return ErrPartyConflict }
 pos := PartyPosition(p,now)
 switch c.Action {
 case "play":
  if len(p.Queue)==0 { return ErrPartyInvalid }; p.Playing=true
 case "pause": p.Playing=false
 case "seek":
  if math.IsNaN(c.Position)||math.IsInf(c.Position,0)||c.Position<0||c.Position>86400 { return ErrPartyInvalid }; pos=c.Position
 case "next":
  if p.Index+1<len(p.Queue) { p.Index++; pos=0 } else { p.Playing=false; pos=0 }
 case "select":
  if c.Index<0||c.Index>=len(p.Queue) { return ErrPartyInvalid }; p.Index=c.Index; pos=0; p.Playing=true
 case "add":
  if c.TrackID<=0||len(p.Queue)>=200 { return ErrPartyInvalid }
  p.Queue=append(p.Queue,c.TrackID)
  if p.Index<0 { p.Index=0; pos=0 }
 case "remove":
  if c.Index<0||c.Index>=len(p.Queue) { return ErrPartyInvalid }
  p.Queue=append(p.Queue[:c.Index],p.Queue[c.Index+1:]...)
  if len(p.Queue)==0 { p.Index=-1; p.Playing=false; pos=0 } else if c.Index<p.Index { p.Index-- } else if c.Index==p.Index { if p.Index>=len(p.Queue) { p.Index=len(p.Queue)-1 }; pos=0 }
 case "end": p.Closed=true; p.Playing=false
 default: return ErrPartyInvalid
 }
 p.Position=pos; p.AnchorMS=now; p.Revision++
 p.Members[member].SeenMS=now
 return nil
}
