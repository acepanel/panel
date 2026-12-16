package types

type ProjectType string

const (
	ProjectTypeGeneral ProjectType = "general"
	ProjectTypePHP     ProjectType = "php"
	ProjectTypeJava    ProjectType = "java"
	ProjectTypeGo      ProjectType = "go"
	ProjectTypePython  ProjectType = "python"
	ProjectTypeNodejs  ProjectType = "nodejs"
	ProjectTypeDotnet  ProjectType = "dotnet"
)

type ProjectDetail struct {
	ID              uint        `json:"id"`
	Name            string      `json:"name"`
	Type            ProjectType `json:"type"`
	Description     string      `json:"description"`
	RootDir         string      `json:"root_dir"`
	WorkingDir      string      `json:"working_dir"`
	ExecStartPre    string      `json:"exec_start_pre"`
	ExecStartPost   string      `json:"exec_start_post"`
	ExecStart       string      `json:"exec_start"`
	ExecStop        string      `json:"exec_stop"`
	ExecReload      string      `json:"exec_reload"`
	User            string      `json:"user"`
	Restart         string      `json:"restart"`
	RestartSec      string      `json:"restart_sec"`
	RestartMax      int         `json:"restart_max"`
	TimeoutStartSec int         `json:"timeout_start_sec"`
	TimeoutStopSec  int         `json:"timeout_stop_sec"`
	Environments    []KV        `json:"environments"`
	StandardOutput  string      `json:"standard_output"` // journal 或 file:/path
	StandardError   string      `json:"standard_error"`  // journal 或 file:/path
	Requires        []string    `json:"requires"`
	Wants           []string    `json:"wants"`
	After           []string    `json:"after"`
	Before          []string    `json:"before"`

	// 运行状态
	Status      string  `json:"status"`
	Enabled     bool    `json:"enabled"` // 是否自启动
	PID         int     `json:"pid"`
	Memory      int64   `json:"memory"` // 字节
	CPU         float64 `json:"cpu"`
	Uptime      string  `json:"uptime"`
	MemoryLimit float64 `json:"memory_limit"` // 字节
	CPUQuota    float64 `json:"cpu_quota"`    // 百分比

	NoNewPrivileges bool     `json:"no_new_privileges"`
	ProtectTmp      bool     `json:"protect_tmp"`
	ProtectHome     bool     `json:"protect_home"`
	ProtectSystem   string   `json:"protect_system"` // full 或 strict
	ReadWritePaths  []string `json:"read_write_paths"`
	ReadOnlyPaths   []string `json:"read_only_paths"`
}
