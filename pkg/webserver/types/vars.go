package types

import "strings"

// ApacheVars nginx 变量到 Apache 占位符的映射
var ApacheVars = NewVarMap([][2]string{
	{"$proxy_add_x_forwarded_for", "%{HTTP:X-Forwarded-For}"},
	{"$remote_addr", "%{REMOTE_ADDR}"},
	{"$host", "%{HTTP_HOST}"},
	{"$http_host", "%{HTTP_HOST}"},
	{"$request_uri", "%{REQUEST_URI}"},
	{"$server_name", "%{SERVER_NAME}"},
	{"$server_port", "%{SERVER_PORT}"},
	{"$scheme", "%{REQUEST_SCHEME}"},
})

// VarMap nginx 变量与方言占位符的双向映射，同一占位符回读取表中首个
type VarMap struct {
	toNative *strings.Replacer
	toNginx  *strings.Replacer
}

func NewVarMap(pairs [][2]string) *VarMap {
	native := make([]string, 0, len(pairs)*2)
	nginx := make([]string, 0, len(pairs)*2)
	seen := make(map[string]bool, len(pairs))
	for _, p := range pairs {
		native = append(native, p[0], p[1])
		if !seen[p[1]] {
			seen[p[1]] = true
			nginx = append(nginx, p[1], p[0])
		}
	}

	return &VarMap{toNative: strings.NewReplacer(native...), toNginx: strings.NewReplacer(nginx...)}
}

func (m *VarMap) ToNative(value string) string {
	return m.toNative.Replace(value)
}

func (m *VarMap) ToNginx(value string) string {
	return m.toNginx.Replace(value)
}

// ApacheHeaderValue 含变量的头值须写成 expr 形式
func ApacheHeaderValue(value string) string {
	native := ApacheVars.ToNative(value)
	if native == value {
		return value
	}
	return "expr=" + native
}

func ParseApacheHeaderValue(value string) string {
	expr, ok := strings.CutPrefix(value, "expr=")
	if !ok {
		return value
	}
	return ApacheVars.ToNginx(expr)
}
