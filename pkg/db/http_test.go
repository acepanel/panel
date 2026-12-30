package db

import (
	"crypto/tls"
	"encoding/pem"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestDatabaseTLSRejectsUntrustedCertificate(t *testing.T) {
	srv := httptest.NewTLSServer(http.NotFoundHandler())
	defer srv.Close()
	address := srv.Listener.Addr().String()
	var certErr *tls.CertificateVerificationError

	_, err := NewClickHouse(t.Context(), "", "", address, TLSVerify)
	check.ErrorAs(t, err, &certErr)
	_, err = NewElasticsearch(t.Context(), address, "", "", TLSVerify)
	check.ErrorAs(t, err, &certErr)
	_, err = NewRedis(t.Context(), "", "", address, TLSVerify)
	check.ErrorAs(t, err, &certErr)
}

func TestDatabaseTLSSkipVerify(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}))
	defer srv.Close()

	client := newHTTPClient(srv.Listener.Addr().String(), TLSSkipVerify)
	defer func() { _ = client.Close() }()
	resp, err := client.R().SetContext(t.Context()).Get("/")
	must.NoError(t, err)
	check.Equal(t, resp.StatusCode(), http.StatusNoContent)

	// 握手成功后才会读到非 Redis 协议的响应
	var certErr *tls.CertificateVerificationError
	_, err = NewRedis(t.Context(), "", "secret", srv.Listener.Addr().String(), TLSSkipVerify)
	must.Error(t, err)
	check.False(t, errors.As(err, &certErr))
}

func TestDatabaseHTTPSRejectsDowngrade(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Location", "http://"+r.Host+"/")
		w.WriteHeader(http.StatusTemporaryRedirect)
	}))
	defer srv.Close()

	client := newHTTPClient(srv.Listener.Addr().String(), TLSVerify)
	defer func() { _ = client.Close() }()
	client.SetRootCertificateFromString(string(pem.EncodeToMemory(&pem.Block{
		Type: "CERTIFICATE", Bytes: srv.Certificate().Raw,
	})))
	resp, err := client.R().SetContext(t.Context()).Get("/")
	must.NoError(t, err)
	check.Equal(t, resp.StatusCode(), http.StatusTemporaryRedirect)
}
