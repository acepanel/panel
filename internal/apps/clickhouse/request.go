package clickhouse

type SetDefaultPassword struct {
	Password string `form:"password" json:"password" validate:"required && password"`
}

type ConfigTune struct {
	ListenHost     string `form:"listen_host" json:"listen_host"`
	HTTPPort       string `form:"http_port" json:"http_port" validate:"number && min:1 && max:65535"`
	TCPPort        string `form:"tcp_port" json:"tcp_port" validate:"number && min:1 && max:65535"`
	MaxMemoryUsage string `form:"max_memory_usage" json:"max_memory_usage"`
	MaxThreads     string `form:"max_threads" json:"max_threads"`
	Path           string `form:"path" json:"path" validate:"unix_path"`
	TmpPath        string `form:"tmp_path" json:"tmp_path" validate:"unix_path"`
	LogLevel       string `form:"log_level" json:"log_level" validate:"in:trace,debug,information,warning,error"`
}
