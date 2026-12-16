package docker

type LogOpts struct {
	MaxSize string `json:"max-size,omitempty"` // 如 "10m"
	MaxFile string `json:"max-file,omitempty"` // 如 "3"
}

type Settings struct {
	RegistryMirrors    []string `json:"registry-mirrors,omitempty"`
	InsecureRegistries []string `json:"insecure-registries,omitempty"`
	LiveRestore        bool     `json:"live-restore,omitempty"`
	LogDriver          string   `json:"log-driver,omitempty"`
	LogOpts            LogOpts  `json:"log-opts"`
	CgroupDriver       string   `json:"cgroup-driver,omitempty" validate:"in:systemd,cgroupfs"` // 存于 exec-opts
	Hosts              []string `json:"hosts,omitempty"`                                        // Socket 路径
	DataRoot           string   `json:"data-root,omitempty"`
	StorageDriver      string   `json:"storage-driver,omitempty"`
	DNS                []string `json:"dns,omitempty"`
	FirewallBackend    string   `json:"firewall-backend,omitempty" validate:"in:iptables,nftables"`
	Iptables           *bool    `json:"iptables,omitempty"`
	Ip6tables          *bool    `json:"ip6tables,omitempty"`
	IpForward          *bool    `json:"ip-forward,omitempty"`
	IPv6               *bool    `json:"ipv6,omitempty"`
	Bip                string   `json:"bip,omitempty"` // 默认 bridge 网络 IP 段
}

type UpdateSettings struct {
	Settings Settings `json:"settings" validate:"required"`
}
