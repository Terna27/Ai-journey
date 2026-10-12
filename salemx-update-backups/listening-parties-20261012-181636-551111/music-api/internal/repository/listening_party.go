package repository

import (
 "context"
 "encoding/json"
 "errors"
 "music-api/internal/models"
 "github.com/jackc/pgx/v5"
 "github.com/jackc/pgx/v5/pgxpool"
)
// PartyRepository keeps each room consistent across API instances.
type PartyRepository struct { DB *pgxpool.Pool }
func (r *PartyRepository) Create(ctx context.Context, p models.ListeningParty) error {
 data,err:=json.Marshal(p); if err!=nil { return err }
 _,err=r.DB.Exec(ctx,`INSERT INTO listening_parties(code,state,expires_at) VALUES($1,$2, NOW()+INTERVAL '24 hours')`,p.Code,data)
 return err
}
func (r *PartyRepository) Update(ctx context.Context, code string, apply func(*models.ListeningParty) error) (models.ListeningParty,error) {
 var p models.ListeningParty
 tx,err:=r.DB.Begin(ctx); if err!=nil { return p,err }; defer tx.Rollback(ctx)
 var data []byte
 err=tx.QueryRow(ctx,`SELECT state FROM listening_parties WHERE code=$1 AND expires_at>NOW() FOR UPDATE`,code).Scan(&data)
 if errors.Is(err,pgx.ErrNoRows) { return p,pgx.ErrNoRows }; if err!=nil { return p,err }
 if err=json.Unmarshal(data,&p);err!=nil { return p,err }
 if err=apply(&p);err!=nil { return p,err }
 data,err=json.Marshal(p);if err!=nil { return p,err }
 if _,err=tx.Exec(ctx,`UPDATE listening_parties SET state=$2 WHERE code=$1`,code,data);err!=nil { return p,err }
 err=tx.Commit(ctx); return p,err
}
