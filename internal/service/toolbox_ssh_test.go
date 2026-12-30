package service

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"
)

type sshKeyClient struct {
	t      *testing.T
	svc    *ToolboxSSHService
	router *chi.Mux
}

func newSSHKeyClient(t *testing.T) *sshKeyClient {
	t.Helper()
	svc := &ToolboxSSHService{keyDir: t.TempDir(), t: gotext.NewLocale("", "en"), log: slog.New(slog.DiscardHandler)}
	router := chi.NewRouter()
	router.Get("/", svc.GetRootKey)
	router.Post("/", svc.GenerateRootKey)
	return &sshKeyClient{t: t, svc: svc, router: router}
}

func (c *sshKeyClient) handle(method, path, body string, status int) string {
	c.t.Helper()
	w := httptest.NewRecorder()
	req := httptest.NewRequest(method, path, strings.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	c.router.ServeHTTP(w, req)
	must.Equal(c.t, w.Code, status)
	var response Envelope[string]
	must.NoError(c.t, json.Unmarshal(w.Body.Bytes(), &response))
	return response.Data
}

func TestSSHRootKeyTypes(t *testing.T) {
	c := newSSHKeyClient(t)
	bin := t.TempDir()
	t.Setenv("PATH", bin)
	keyTypes := func() []string {
		return lo.Map(c.svc.rootKeys(t.Context()), func(key rootSSHKey, _ int) string { return key.KeyType })
	}
	check.DeepEqual(t, keyTypes(), []string{"ecdsa", "ed25519", "rsa"})

	must.NoError(t, os.WriteFile(filepath.Join(bin, "ssh"), []byte("#!/bin/sh\necho ssh-mldsa44-ed25519@openssh.com\necho ssh-mldsa87-p384\n"), 0700))
	check.DeepEqual(t, keyTypes(), []string{"ecdsa", "ed25519", "rsa", "mldsa87-p384"})

	for _, keyType := range []string{"", "mldsa44-ed25519", "../unexpected"} {
		c.handle(http.MethodPost, "/", `{"key_type":"`+keyType+`"}`, http.StatusUnprocessableEntity)
	}
}

func TestSSHRootKeyGeneration(t *testing.T) {
	if _, err := exec.LookPath("ssh-keygen"); err != nil {
		t.Skip("ssh-keygen not installed")
	}
	c := newSSHKeyClient(t)
	read := func(name string) string {
		data, err := os.ReadFile(filepath.Join(c.svc.keyDir, name))
		must.NoError(t, err)
		return string(data)
	}
	must.NoError(t, os.WriteFile(filepath.Join(c.svc.keyDir, "authorized_keys"), []byte("keep"), 0600))
	for _, key := range c.svc.rootKeys(t.Context()) {
		t.Run(key.KeyType, func(t *testing.T) {
			body := `{"key_type":"` + key.KeyType + `"}`
			first := c.handle(http.MethodPost, "/", body, http.StatusOK)
			check.Equal(t, c.handle(http.MethodGet, "/?key_type="+key.KeyType, "", http.StatusOK), first)
			st, err := os.Stat(filepath.Join(c.svc.keyDir, key.Filename))
			must.NoError(t, err)
			check.Equal(t, st.Mode().Perm(), os.FileMode(0600))
			firstPub := read(key.Filename + ".pub")

			c.handle(http.MethodPost, "/", body, http.StatusConflict)
			second := c.handle(http.MethodPost, "/", `{"key_type":"`+key.KeyType+`","overwrite":true}`, http.StatusOK)
			check.NotEqual(t, second, first)
			check.Equal(t, read(key.Filename), second)
			authorized := read("authorized_keys")
			check.True(t, strings.HasPrefix(authorized, "keep\n"))
			check.Contains(t, authorized, firstPub)
			check.Contains(t, authorized, read(key.Filename+".pub"))
		})
	}
	check.True(t, strings.HasPrefix(read("id_ecdsa.pub"), "ecdsa-sha2-nistp384 "))
}

func TestSSHRootKeyKeepsOldOnFailure(t *testing.T) {
	if _, err := exec.LookPath("ssh-keygen"); err != nil {
		t.Skip("ssh-keygen not installed")
	}
	c := newSSHKeyClient(t)
	// 在更新授权文件时强制失败
	must.NoError(t, os.Mkdir(filepath.Join(c.svc.keyDir, "authorized_keys"), 0700))
	path := filepath.Join(c.svc.keyDir, "id_ecdsa")
	must.NoError(t, os.WriteFile(path, []byte("old"), 0600))
	c.handle(http.MethodPost, "/", `{"key_type":"ecdsa","overwrite":true}`, http.StatusInternalServerError)
	got, err := os.ReadFile(path)
	must.NoError(t, err)
	check.Equal(t, string(got), "old")
}
