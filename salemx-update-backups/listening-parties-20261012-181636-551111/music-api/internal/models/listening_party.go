package models

// Party state is persisted atomically under a PostgreSQL row lock.
type ListeningParty struct {
 Code string `json:"code"`
 Name string `json:"name"`
 HostID int `json:"host_id"`
 Queue []int `json:"queue"`
 Index int `json:"index"`
 Playing bool `json:"playing"`
 Position float64 `json:"position"`
 AnchorMS int64 `json:"anchor_ms"`
 Revision int64 `json:"revision"`
 Closed bool `json:"closed"`
 Members []PartyMember `json:"members"`
 Messages []PartyMessage `json:"messages"`
}
type PartyMember struct {
 UserID int `json:"user_id"`
 Name string `json:"name"`
 SeenMS int64 `json:"seen_ms"`
 LastMessageMS int64 `json:"last_message_ms"`
}
type PartyMessage struct {
 ID int64 `json:"id"`
 UserID int `json:"user_id"`
 Name string `json:"name"`
 Text string `json:"text"`
 Reaction bool `json:"reaction"`
 SentMS int64 `json:"sent_ms"`
}
type PartyCommand struct {
 Action string `json:"action"`
 Text string `json:"text"`
 Position float64 `json:"position"`
 TrackID int `json:"track_id"`
 Index int `json:"index"`
 Revision int64 `json:"revision"`
}
