package repository_test

import (
 "context"
 "crypto/rand"
 "encoding/hex"
 "os"
 "sync"
 "testing"
 "time"
 "music-api/internal/repository"
 "music-api/internal/models"
 "music-api/internal/services"
 "github.com/jackc/pgx/v5/pgxpool"
)
// Use a dedicated test database with the Listening Parties migration applied.
func TestPartyConcurrentUpdates(t *testing.T) {
 url:=os.Getenv("PARTY_TEST_DATABASE_URL");if url=="" { t.Skip("PARTY_TEST_DATABASE_URL not set") }
 ctx,cancel:=context.WithTimeout(context.Background(),20*time.Second);defer cancel()
 pool,e:=pgxpool.New(ctx,url);if e!=nil {t.Fatal(e)};defer pool.Close()
 r:=repository.PartyRepository{DB:pool}
 b:=make([]byte,12);if _,e=rand.Read(b);e!=nil {t.Fatal(e)};code:=hex.EncodeToString(b)
 now:=time.Now().UnixMilli()
 p:=models.ListeningParty{Code:code,HostID:1,Index:-1,Revision:1,Queue:[]int{},Members:[]models.PartyMember{{UserID:1,SeenMS:now},{UserID:2,SeenMS:now}},Messages:[]models.PartyMessage{}}
 if e=r.Create(ctx,p);e!=nil{t.Fatal(e)}
 defer pool.Exec(context.Background(),`DELETE FROM listening_parties WHERE code=$1`,code)
 var wg sync.WaitGroup;errs:=make(chan error,2)
 for _,uid:=range []int{1,2} {
  wg.Add(1);go func(id int){defer wg.Done();_,err:=r.Update(ctx,code,func(p *models.ListeningParty)error{return services.ApplyPartyCommand(p,id,"User",models.PartyCommand{Action:"chat",Text:"concurrent message"},time.Now().UnixMilli())});errs<-err}(uid)
 }
 wg.Wait();close(errs);for e=range errs{if e!=nil{t.Fatal(e)}}
 got,e:=r.Update(ctx,code,func(p *models.ListeningParty)error{return nil});if e!=nil{t.Fatal(e)}
 if len(got.Messages)!=2||got.Messages[0].ID==got.Messages[1].ID{t.Fatal("lost concurrent update",got.Messages)}
}
