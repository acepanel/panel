package mongodb

type SetAdminPassword struct {
	Password string `form:"password" json:"password" validate:"required && password"`
}

type ConfigTune struct {
	DbPath        string `form:"db_path" json:"db_path" validate:"unix_path"`
	CacheSizeGB   string `form:"cache_size_gb" json:"cache_size_gb"`
	Port          string `form:"port" json:"port" validate:"number && min:1 && max:65535"`
	BindIp        string `form:"bind_ip" json:"bind_ip"`
	SystemLogPath string `form:"system_log_path" json:"system_log_path" validate:"unix_path"`
	Authorization string `form:"authorization" json:"authorization" validate:"in:enabled,disabled"`
}
