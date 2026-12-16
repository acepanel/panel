package stalwart

import "fmt"

// listeners 可开关的 STARTTLS 监听器
var listeners = map[string]struct {
	protocol string
	port     uint
}{
	"submission": {protocol: "smtp", port: 587},
	"imap":       {protocol: "imap", port: 143},
	"pop3":       {protocol: "pop3", port: 110},
}

// listenerSpec 返回监听器的创建参数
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

func (s *App) listenerPort(name string) uint {
	return listeners[name].port
}
