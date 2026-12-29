package db

import (
	"time"

	"resty.dev/v3"
)

func newHTTPClient(address string, useTLS bool) *resty.Client {
	client := resty.New().SetTimeout(10 * time.Second)
	if useTLS {
		// 数据库请求不跟随重定向，避免凭据或查询内容被转发到明文地址
		return client.SetBaseURL("https://" + address).SetRedirectPolicy(resty.RedirectNoPolicy())
	}
	return client.SetBaseURL("http://" + address)
}
