package nginx

import "time"

type ConfigTune struct {
	WorkerProcesses           string `form:"worker_processes" json:"worker_processes"`
	WorkerConnections         string `form:"worker_connections" json:"worker_connections"`
	KeepaliveTimeout          string `form:"keepalive_timeout" json:"keepalive_timeout"`
	ClientMaxBodySize         string `form:"client_max_body_size" json:"client_max_body_size"`
	ClientBodyBufferSize      string `form:"client_body_buffer_size" json:"client_body_buffer_size"`
	ClientHeaderBufferSize    string `form:"client_header_buffer_size" json:"client_header_buffer_size"`
	ServerNamesHashBucketSize string `form:"server_names_hash_bucket_size" json:"server_names_hash_bucket_size"`
	ServerTokens              string `form:"server_tokens" json:"server_tokens"`
	Reuseport                 bool   `form:"reuseport" json:"reuseport"` // 作用于内置默认站点的 TCP 监听
	Gzip                      string `form:"gzip" json:"gzip"`
	GzipMinLength             string `form:"gzip_min_length" json:"gzip_min_length"`
	GzipCompLevel             string `form:"gzip_comp_level" json:"gzip_comp_level"`
	GzipTypes                 string `form:"gzip_types" json:"gzip_types"`
	GzipVary                  string `form:"gzip_vary" json:"gzip_vary"`
	GzipProxied               string `form:"gzip_proxied" json:"gzip_proxied"`
	Brotli                    string `form:"brotli" json:"brotli"`
	BrotliMinLength           string `form:"brotli_min_length" json:"brotli_min_length"`
	BrotliCompLevel           string `form:"brotli_comp_level" json:"brotli_comp_level"`
	BrotliTypes               string `form:"brotli_types" json:"brotli_types"`
	BrotliStatic              string `form:"brotli_static" json:"brotli_static"`
	Zstd                      string `form:"zstd" json:"zstd"`
	ZstdMinLength             string `form:"zstd_min_length" json:"zstd_min_length"`
	ZstdCompLevel             string `form:"zstd_comp_level" json:"zstd_comp_level"`
	ZstdTypes                 string `form:"zstd_types" json:"zstd_types"`
	ZstdStatic                string `form:"zstd_static" json:"zstd_static"`
}

type StreamServer struct {
	Name                string        `form:"name" json:"name" uri:"-" validate:"required && regex:\"^[a-zA-Z0-9_-]+$\" && not_regex:\"^upstream_\""` // 路径参数中的 name 是旧名，不可绑定到此字段
	Listen              string        `form:"listen" json:"listen" validate:"required"`                                                               // 如 12345、0.0.0.0:12345、[::]:12345
	UDP                 bool          `form:"udp" json:"udp"`
	ProxyPass           string        `form:"proxy_pass" json:"proxy_pass" validate:"required"` // 地址或 upstream 名称
	ProxyProtocol       bool          `form:"proxy_protocol" json:"proxy_protocol"`
	ProxyTimeout        time.Duration `form:"proxy_timeout" json:"proxy_timeout"`
	ProxyConnectTimeout time.Duration `form:"proxy_connect_timeout" json:"proxy_connect_timeout"`
	SSL                 bool          `form:"ssl" json:"ssl"`
	SSLCertificate      string        `form:"ssl_certificate" json:"ssl_certificate" validate:"required_if:SSL,true"`         // 文件路径
	SSLCertificateKey   string        `form:"ssl_certificate_key" json:"ssl_certificate_key" validate:"required_if:SSL,true"` // 文件路径
}

type StreamUpstream struct {
	Name            string            `form:"name" json:"name" uri:"-" validate:"required && regex:\"^[a-zA-Z0-9_-]+$\""` // 路径参数中的 name 是旧名，不可绑定到此字段
	Servers         map[string]string `form:"servers" json:"servers" validate:"required"`                                 // 键为地址，值为参数，如 weight=5
	Algo            string            `form:"algo" json:"algo"`                                                           // 如 least_conn、hash $remote_addr
	Resolver        []string          `form:"resolver" json:"resolver"`                                                   // 地址与参数，如 8.8.8.8、ipv6=off
	ResolverTimeout time.Duration     `form:"resolver_timeout" json:"resolver_timeout"`
}
