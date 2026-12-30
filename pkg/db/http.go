package db

import (
	"crypto/tls"
	"time"

	"resty.dev/v3"
)

func newHTTPClient(address string, mode TLSMode) *resty.Client {
	client := resty.New().SetTimeout(10 * time.Second)
	if mode == TLSDisabled {
		return client.SetBaseURL("http://" + address)
	}
	return client.SetBaseURL("https://" + address).
		SetTLSClientConfig(&tls.Config{InsecureSkipVerify: mode == TLSSkipVerify}). //nolint:gosec
		SetRedirectPolicy(resty.RedirectNoPolicy())                                 // 避免凭据被转发到明文地址
}
