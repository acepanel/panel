package request

type DatabaseServerCreate struct {
	Name          string `form:"name" json:"name" validate:"required && not_exists:database_servers,name && regex:\"^[a-zA-Z0-9_-]+$\""`
	Type          string `form:"type" json:"type" validate:"required && in:mysql,postgresql,redis,clickhouse,mongodb,sqlite,elasticsearch"`
	Host          string `form:"host" json:"host" validate:"required"`
	Port          uint   `form:"port" json:"port" validate:"min:1 && max:65535"`
	TLS           bool   `form:"tls" json:"tls"`
	TLSSkipVerify bool   `form:"tls_skip_verify" json:"tls_skip_verify"`
	Username      string `form:"username" json:"username"`
	Password      string `form:"password" json:"password"`
	Remark        string `form:"remark" json:"remark"`
}

type DatabaseServerUpdate struct {
	ID            uint   `form:"id" json:"id" validate:"required && exists:database_servers,id"`
	Host          string `form:"host" json:"host" validate:"required"`
	Port          uint   `form:"port" json:"port" validate:"min:1 && max:65535"`
	TLS           *bool  `form:"tls" json:"tls"`
	TLSSkipVerify bool   `form:"tls_skip_verify" json:"tls_skip_verify"`
	Username      string `form:"username" json:"username"`
	Password      string `form:"password" json:"password"`
	Remark        string `form:"remark" json:"remark"`
}

type DatabaseServerUpdateRemark struct {
	ID     uint   `form:"id" json:"id" validate:"required && exists:database_servers,id"`
	Remark string `form:"remark" json:"remark"`
}
