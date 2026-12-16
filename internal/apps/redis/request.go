package redis

import "github.com/acepanel/panel/v3/pkg/types"

// ConfigTune Redis 及兼容服务的配置调优参数
type ConfigTune struct {
	Bind            string `form:"bind" json:"bind"`
	Port            string `form:"port" json:"port" validate:"number && min:1 && max:65535"`
	Databases       string `form:"databases" json:"databases" validate:"number && min:1"`
	Requirepass     string `form:"requirepass" json:"requirepass"`
	Timeout         string `form:"timeout" json:"timeout" validate:"number"`
	TCPKeepalive    string `form:"tcp_keepalive" json:"tcp_keepalive" validate:"number"`
	Maxmemory       string `form:"maxmemory" json:"maxmemory"`
	MaxmemoryPolicy string `form:"maxmemory_policy" json:"maxmemory_policy" validate:"in:noeviction,allkeys-lru,allkeys-lfu,allkeys-random,volatile-lru,volatile-lfu,volatile-random,volatile-ttl"`
	Appendonly      string `form:"appendonly" json:"appendonly" validate:"in:yes,no"`
	Appendfsync     string `form:"appendfsync" json:"appendfsync" validate:"in:always,everysec,no"`
}

type ClientKill struct {
	ID int64 `form:"id" json:"id" validate:"required"`
}

type SlowLogEntry struct {
	ID         int64  `json:"id"`
	Time       string `json:"time"`
	DurationUs int64  `json:"duration_us"`
	Command    string `json:"command"`
	Client     string `json:"client"`
}

type Client struct {
	ID   string `json:"id"`
	Addr string `json:"addr"`
	Name string `json:"name"`
	DB   string `json:"db"`
	Age  string `json:"age"`
	Idle string `json:"idle"`
	Cmd  string `json:"cmd"`
}

type Memory struct {
	Doctor  string     `json:"doctor"`
	NoLimit bool       `json:"no_limit"`
	Items   []types.NV `json:"items"`
}
