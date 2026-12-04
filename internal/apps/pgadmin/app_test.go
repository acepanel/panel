package pgadmin

import (
	"testing"

	"github.com/libtnb/assert/check"
)

func TestCertConf(t *testing.T) {
	s := &App{}
	plain := "PGADMIN_LISTEN=0.0.0.0:5050\n"
	secure := "PGADMIN_LISTEN=0.0.0.0:5050\nGUNICORN_CMD_ARGS=--certfile=/opt/ace/server/pgadmin/cert.pem --keyfile=/opt/ace/server/pgadmin/cert.key\n"
	certPath, keyPath := "/opt/ace/server/pgadmin/cert.pem", "/opt/ace/server/pgadmin/cert.key"

	check.Equal(t, s.certConf(plain, certPath, keyPath, true), secure)
	check.Equal(t, s.certConf(secure, certPath, keyPath, false), plain)

	// 已是目标状态时原样返回，否则每分钟的对齐都会当成有改动去重启服务
	check.Equal(t, s.certConf(plain, certPath, keyPath, false), plain)
	check.Equal(t, s.certConf(secure, certPath, keyPath, true), secure)
	untidy := "PGADMIN_LISTEN=0.0.0.0:5050"
	check.Equal(t, s.certConf(untidy, certPath, keyPath, false), untidy)

	// 证书路径变了要换成新的，不能叠加
	check.Equal(t, s.certConf("PGADMIN_LISTEN=0.0.0.0:5050\nGUNICORN_CMD_ARGS=--certfile=/old.pem --keyfile=/old.key\n", certPath, keyPath, true), secure)
}
