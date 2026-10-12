package services

import (
 "errors"
 "testing"
 "music-api/internal/models"
)
func partyFixture() models.ListeningParty {
 return models.ListeningParty{HostID:1,Queue:[]int{10,20},Index:0,Position:12,AnchorMS:100000,Revision:1,Members:[]models.PartyMember{{UserID:1,Name:"Host",SeenMS:100000}},Messages:[]models.PartyMessage{}}
}
func TestPartyHostAuthorizationAndMembership(t *testing.T) {
 p:=partyFixture()
 if e:=ApplyPartyCommand(&p,2,"Guest",models.PartyCommand{Action:"state"},100001);!errors.Is(e,ErrPartyForbidden){t.Fatal(e)}
 if e:=ApplyPartyCommand(&p,2,"Guest",models.PartyCommand{Action:"join"},100001);e!=nil{t.Fatal(e)}
 for _,a:=range []string{"play","pause","seek","next","add","remove","end"} {
  e:=ApplyPartyCommand(&p,2,"Guest",models.PartyCommand{Action:a,Revision:1},100002)
  if !errors.Is(e,ErrPartyForbidden){t.Fatalf("guest %s: %v",a,e)}
 }
 if e:=ApplyPartyCommand(&p,2,"Guest",models.PartyCommand{Action:"chat",Text:"hello"},101000);e!=nil{t.Fatal(e)}
 if len(p.Messages)!=1||p.Messages[0].Name!="Guest"{t.Fatal(p.Messages)}
}
func TestPartyClockAndPause(t *testing.T) {
 p:=partyFixture()
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"play",Revision:1},100000);e!=nil{t.Fatal(e)}
 if pos:=PartyPosition(&p,105000);pos!=17{t.Fatal(pos)}
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"pause",Revision:2},105000);e!=nil{t.Fatal(e)}
 if pos:=PartyPosition(&p,120000);pos!=17{t.Fatal(pos)}
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"seek",Position:35,Revision:3},120000);e!=nil{t.Fatal(e)}
 if p.Position!=35||p.Playing{t.Fatal(p)}
}
func TestPartyStaleCommandAndQueueEnd(t *testing.T) {
 p:=partyFixture()
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"play",Revision:0},100001);!errors.Is(e,ErrPartyConflict){t.Fatal(e)}
 if p.Playing||p.Revision!=1{t.Fatal("stale command changed playback")}
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"select",Index:1,Revision:1},100001);e!=nil{t.Fatal(e)}
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"next",Revision:2},100002);e!=nil{t.Fatal(e)}
 if p.Playing||p.Position!=0||p.Index!=1{t.Fatal(p)}
}
func TestPartyExpiryAndHostLeave(t *testing.T) {
 p:=partyFixture()
 if e:=ApplyPartyCommand(&p,2,"Guest",models.PartyCommand{Action:"join"},190001);!errors.Is(e,ErrPartyMissing){t.Fatal(e)}
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"leave"},100001);e!=nil{t.Fatal(e)}
 if !p.Closed||p.Playing{t.Fatal(p)}
 if e:=ApplyPartyCommand(&p,2,"Guest",models.PartyCommand{Action:"join"},100002);!errors.Is(e,ErrPartyMissing){t.Fatal(e)}
}
func TestPartyChatRateLimitAndBoundedHistory(t *testing.T) {
 p:=partyFixture()
 for i:=int64(0);i<105;i++ {
  now:=100000+i*1000
  // Host stays alive during the test, just as polling refreshes the heartbeat.
  p.Members[0].SeenMS=now
  if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"chat",Text:"hello"},now);e!=nil{t.Fatal(e)}
 }
 if len(p.Messages)!=100||p.Messages[0].ID!=6||p.Messages[99].ID!=105{t.Fatal(p.Messages)}
 if e:=ApplyPartyCommand(&p,1,"Host",models.PartyCommand{Action:"reaction",Text:"🔥"},204100);!errors.Is(e,ErrPartyRate){t.Fatal(e)}
}
