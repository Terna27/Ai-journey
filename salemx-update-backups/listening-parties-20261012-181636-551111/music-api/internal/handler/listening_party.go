package handler

import (
 "crypto/rand"
 "encoding/hex"
 "encoding/json"
 "errors"
 "io"
 "math"
 "net/http"
 "strings"
 "time"
 "unicode/utf8"
 "music-api/internal/middleware"
 "music-api/internal/models"
 "music-api/internal/repository"
 "music-api/internal/services"
 "github.com/jackc/pgx/v5"
)
type ListeningPartyHandler struct {
 Repo *repository.PartyRepository
 Music *repository.MusicRepository
 Users *repository.UserRepository
}
type partyResponse struct {
 Party models.ListeningParty `json:"party"`
 Tracks []models.Music `json:"tracks"`
 ServerMS int64 `json:"server_ms"`
 Position float64 `json:"position"`
}
func partyDecode(w http.ResponseWriter,r *http.Request,v any) bool {
 d:=json.NewDecoder(http.MaxBytesReader(w,r.Body,8192)); d.DisallowUnknownFields()
 if d.Decode(v)!=nil || d.Decode(new(any))!=io.EOF { WriteError(w,400,"INVALID_INPUT","Invalid request body."); return false }; return true
}
func partyError(w http.ResponseWriter,err error) {
 switch {
 case errors.Is(err,services.ErrPartyMissing),errors.Is(err,pgx.ErrNoRows): WriteError(w,404,"PARTY_NOT_FOUND","This party has ended or the invite code is invalid.")
 case errors.Is(err,services.ErrPartyForbidden): WriteError(w,403,"PARTY_FORBIDDEN",err.Error())
 case errors.Is(err,services.ErrPartyInvalid): WriteError(w,400,"INVALID_PARTY_COMMAND",err.Error())
 case errors.Is(err,services.ErrPartyConflict): WriteError(w,409,"PARTY_CHANGED",err.Error())
 case errors.Is(err,services.ErrPartyRate): WriteError(w,429,"PARTY_RATE_LIMIT",err.Error())
 default: WriteError(w,500,"PARTY_ERROR","Could not update the party. Check that the Listening Parties migration has been applied.")
 }
}
func (h *ListeningPartyHandler) respond(w http.ResponseWriter,r *http.Request,p models.ListeningParty) {
 now:=time.Now().UnixMilli()
 tracks:=make([]models.Music,0,len(p.Queue))
 // Re-check public visibility on every snapshot; hidden/deleted tracks never leak.
 for _,id:=range p.Queue {
  track,err:=h.Music.GetPublicByID(r.Context(),id)
  if errors.Is(err,pgx.ErrNoRows) { tracks=append(tracks,models.Music{ID:id,SongTitle:"Track unavailable"}); continue }
  if err!=nil { partyError(w,err); return }; tracks=append(tracks,track)
 }
 active:=make([]models.PartyMember,0,len(p.Members))
 for _,m:=range p.Members { if m.UserID==p.HostID || now-m.SeenMS<45000 { m.LastMessageMS=0; active=append(active,m) } }
 p.Members=active
 w.Header().Set("Cache-Control","no-store")
 WriteJSON(w,200,partyResponse{Party:p,Tracks:tracks,ServerMS:now,Position:services.PartyPosition(&p,now)})
}
func (h *ListeningPartyHandler) Create(w http.ResponseWriter,r *http.Request) {
 uid,ok:=middleware.UserIDFromContext(r.Context());if !ok { WriteError(w,401,"AUTHENTICATION_REQUIRED","Sign in first.");return }
 var input struct { Name string `json:"name"` };if !partyDecode(w,r,&input) { return }
 name:=strings.TrimSpace(input.Name);if name==""||utf8.RuneCountInString(name)>80 { WriteError(w,400,"INVALID_INPUT","Party name must contain 1–80 characters.");return }
 user,err:=h.Users.GetByID(r.Context(),uid);if err!=nil { partyError(w,err);return }
 // Serialize creation per user and cap active rooms to prevent unbounded creation.
 tx,err:=h.Repo.DB.Begin(r.Context());if err!=nil { partyError(w,err);return };defer tx.Rollback(r.Context())
 if _,err=tx.Exec(r.Context(),`SELECT pg_advisory_xact_lock($1)`,int64(uid));err!=nil { partyError(w,err);return }
 if _,err=tx.Exec(r.Context(),`DELETE FROM listening_parties WHERE expires_at<NOW()`);err!=nil { partyError(w,err);return }
 var count int
 err=tx.QueryRow(r.Context(),`SELECT count(*) FROM listening_parties WHERE (state->>'host_id')::int=$1 AND NOT (state->>'closed')::boolean`,uid).Scan(&count)
 if err!=nil { partyError(w,err);return };if count>=5 { WriteError(w,429,"PARTY_LIMIT","End an existing party before creating another (maximum five unclosed rooms).");return }
 b:=make([]byte,12);if _,err=rand.Read(b);err!=nil { partyError(w,err);return }
 now:=time.Now().UnixMilli()
 p:=models.ListeningParty{Code:hex.EncodeToString(b),Name:name,HostID:uid,Queue:[]int{},Index:-1,AnchorMS:now,Revision:1,Members:[]models.PartyMember{{UserID:uid,Name:user.Name,SeenMS:now}},Messages:[]models.PartyMessage{}}
 data,err:=json.Marshal(p);if err!=nil { partyError(w,err);return }
 _,err=tx.Exec(r.Context(),`INSERT INTO listening_parties(code,state,expires_at) VALUES($1,$2,NOW()+INTERVAL '24 hours')`,p.Code,data)
 if err!=nil { partyError(w,err);return };if err=tx.Commit(r.Context());err!=nil { partyError(w,err);return }
 h.respond(w,r,p)
}
func (h *ListeningPartyHandler) State(w http.ResponseWriter,r *http.Request) { h.execute(w,r,models.PartyCommand{Action:"state"}) }
func (h *ListeningPartyHandler) Join(w http.ResponseWriter,r *http.Request) { h.execute(w,r,models.PartyCommand{Action:"join"}) }
func (h *ListeningPartyHandler) Command(w http.ResponseWriter,r *http.Request) {
 var c models.PartyCommand; if !partyDecode(w,r,&c) { return }
 // state/join have dedicated endpoints; other actions always require membership.
 if c.Action=="join"||c.Action=="state"||math.IsNaN(c.Position)||math.IsInf(c.Position,0) { partyError(w,services.ErrPartyInvalid);return };h.execute(w,r,c)
}
func (h *ListeningPartyHandler) execute(w http.ResponseWriter,r *http.Request,c models.PartyCommand) {
 uid,ok:=middleware.UserIDFromContext(r.Context());if !ok { WriteError(w,401,"AUTHENTICATION_REQUIRED","Sign in first.");return }
 code:=strings.ToLower(strings.TrimSpace(r.PathValue("code")));if len(code)!=24 { partyError(w,services.ErrPartyMissing);return }
 user,err:=h.Users.GetByID(r.Context(),uid);if err!=nil { partyError(w,err);return }
 if c.Action=="add" { t,e:=h.Music.GetPublicByID(r.Context(),c.TrackID);if e!=nil { partyError(w,e);return };if t.AudioURL=="" { partyError(w,services.ErrPartyInvalid);return } }
 p,err:=h.Repo.Update(r.Context(),code,func(p *models.ListeningParty) error { return services.ApplyPartyCommand(p,uid,user.Name,c,time.Now().UnixMilli()) })
 if err!=nil { partyError(w,err);return };h.respond(w,r,p)
}
