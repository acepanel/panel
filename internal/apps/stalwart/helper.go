package stalwart

import "fmt"

// listeners 面板支持开关的 STARTTLS 监听器，名称对应协议与端口
var listeners = map[string]struct {
	protocol string
	port     uint
}{
	"submission": {protocol: "smtp", port: 587},
	"imap":       {protocol: "imap", port: 143},
	"pop3":       {protocol: "pop3", port: 110},
}

// listenerSpec 返回面板支持开关的 STARTTLS 监听器定义
func (s *App) listenerSpec(name string) map[string]any {
	listener := listeners[name]
	return map[string]any{
		"name":        name,
		"protocol":    listener.protocol,
		"bind":        map[string]bool{fmt.Sprintf("[::]:%d", listener.port): true},
		"useTls":      true,
		"implicitTls": false,
	}
}

// listenerPort 是可开关监听器对应的端口
func (s *App) listenerPort(name string) uint {
	return listeners[name].port
}
