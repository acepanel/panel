package fail2ban

type Jail struct {
	Name     string `json:"name"`
	Enabled  bool   `json:"enabled"`
	MaxRetry int    `json:"max_retry"`
	FindTime int    `json:"find_time"`
	BanTime  int    `json:"ban_time"`

	// 以下字段在创建时推导，之后不可修改
	Filter  string `json:"filter"`
	Port    string `json:"port"`
	LogPath string `json:"log_path"`
}

// JailItem 规则列表项
type JailItem struct {
	Jail

	CurrentlyBan *int `json:"currently_ban"` // 未运行时为空
}
