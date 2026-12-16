package firewall

type Operation string

var (
	OperationAdd    Operation = "add"
	OperationRemove Operation = "remove"
)

type Type string

var (
	TypeRich   Type = "rich"
	TypeNormal Type = "normal"
)

type Protocol string

var (
	ProtocolTCP    Protocol = "tcp"
	ProtocolUDP    Protocol = "udp"
	ProtocolTCPUDP Protocol = "tcp/udp"
)

type Strategy string

var (
	StrategyAccept Strategy = "accept"
	StrategyDrop   Strategy = "drop"
	StrategyReject Strategy = "reject"
	StrategyMark   Strategy = "mark"
)

type Direction string

var (
	DirectionIn  Direction = "in"
	DirectionOut Direction = "out"
)

type FireInfo struct {
	Type      Type      `json:"type"`       // rich、normal
	Family    string    `json:"family"`     // ipv4、ipv6
	Address   string    `json:"address"`    // 源地址或目标地址
	PortStart uint      `json:"port_start"` // 1-65535
	PortEnd   uint      `json:"port_end"`   // 1-65535
	Protocol  Protocol  `json:"protocol"`   // tcp、udp、tcp/udp
	Strategy  Strategy  `json:"strategy"`   // accept、drop、reject、mark
	Direction Direction `json:"direction"`  // in、out
}

type FireForwardInfo struct {
	Port       uint     `json:"port"`     // 1-65535
	Protocol   Protocol `json:"protocol"` // tcp、udp、tcp/udp
	TargetIP   string   `json:"target_ip"`
	TargetPort uint     `json:"target_port"` // 1-65535
}

type Forward struct {
	Protocol   Protocol `json:"protocol"` // tcp、udp、tcp/udp
	Port       uint     `json:"port"`     // 1-65535
	TargetIP   string   `json:"target_ip"`
	TargetPort uint     `json:"target_port"` // 1-65535
}
