package request

type SettingPanel struct {
	Name           string   `json:"name" validate:"required"`
	Channel        string   `json:"channel" validate:"required && in:stable,beta"`
	Locale         string   `json:"locale" validate:"required"`
	Entrance       string   `json:"entrance" validate:"required && entrance"`
	EntranceError  string   `json:"entrance_error" validate:"in:418,nginx,close"` // 错误页伪装类型
	LoginCaptcha   bool     `json:"login_captcha"`
	OfflineMode    bool     `json:"offline_mode"`
	AutoUpdate     bool     `json:"auto_update"`
	Lifetime       uint     `json:"lifetime" validate:"required && min:10 && max:43200"` // 单位分钟
	IPHeader       string   `json:"ip_header"`
	TrustedProxies []string `json:"trusted_proxies" validate:"unique && dive && ipcidr"` // 允许设置 IPHeader 的代理
	BindDomain     []string `json:"bind_domain"`
	BindIP         []string `json:"bind_ip" validate:"unique && dive && ipcidr"`
	BindUA         []string `json:"bind_ua"`
	WebsitePath    string   `json:"website_path" validate:"required"`
	BackupPath     string   `json:"backup_path" validate:"required"`
	BackupFormat   string   `json:"backup_format" validate:"in:tar.xz,tar.gz,tar.zst,zip,7z"`
	BackupCPULimit uint     `json:"backup_cpu_limit" validate:"required && min:1 && max:100"` // 占整机 CPU 的百分比
	ProjectPath    string   `json:"project_path" validate:"required"`
	ContainerSock  string   `json:"container_sock"`
	HiddenMenu     []string `json:"hidden_menu"`
	CustomLogo     string   `json:"custom_logo" validate:"url"`
	IPDBType       string   `json:"ipdb_type" validate:"in:custom,subscribe"` // 空表示禁用
	IPDBURL        string   `json:"ipdb_url"`
	IPDBPath       string   `json:"ipdb_path"`
	Port           uint     `json:"port" validate:"required && min:1 && max:65535"`
	TLS            string   `json:"tls" validate:"required && in:acme,self-signed,custom"`
	PublicIP       []string `json:"public_ip"`
	Cert           string   `json:"cert" validate:"required_if:TLS,custom"`
	Key            string   `json:"key" validate:"required_if:TLS,custom"`
}

type SettingCert struct {
	Cert string `json:"cert" validate:"required"`
	Key  string `json:"key" validate:"required"`
}

type SettingMemo struct {
	Content string `json:"content"`
}
