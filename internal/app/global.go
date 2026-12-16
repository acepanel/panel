package app

import (
	"sync/atomic"
	"time"
)

var StartTime = time.Now()

const (
	StatusNormal int32 = iota
	StatusUpgrade
)

var (
	Key    string
	Root   string
	Locale string
	IsCli  bool
	Status atomic.Int32 // 零值为 StatusNormal
)

// 构建时通过 ldflags 注入
var (
	Version    = "0.0.0"
	BuildTime  string
	CommitHash string
	GoVersion  string
	BuildID    string
	BuildUser  string
	BuildHost  string
)
