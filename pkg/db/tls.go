package db

// TLSMode 数据库连接的加密方式
type TLSMode uint8

const (
	TLSDisabled   TLSMode = iota // 明文
	TLSVerify                    // 校验证书与主机名
	TLSSkipVerify                // 加密但忽略证书校验
)
