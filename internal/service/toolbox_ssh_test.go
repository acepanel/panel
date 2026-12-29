package service

import (
	"bytes"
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
	"golang.org/x/crypto/ssh"
)

func newSSHKeyService(t *testing.T) (*ToolboxSSHService, *chi.Mux) {
	t.Helper()
	s := &ToolboxSSHService{keyDir: t.TempDir(), t: gotext.NewLocale("", "en"), log: slog.New(slog.DiscardHandler)}
	r := chi.NewRouter()
	r.Get("/", s.GetRootKey)
	r.Post("/", s.GenerateRootKey)
	return s, r
}

func TestSSHRootKeyTypes(t *testing.T) {
	s, router := newSSHKeyService(t)
	bin := t.TempDir()
	must.NoError(t, os.WriteFile(filepath.Join(bin, "ssh"), []byte("#!/bin/sh\necho ssh-ed25519\necho ssh-rsa\necho ssh-mldsa44-ed25519@openssh.com\necho ssh-mldsa87-p384\n"), 0700))
	must.NoError(t, os.WriteFile(filepath.Join(bin, "ssh-keygen"), []byte("#!/bin/sh\necho '[-t ed25519|rsa|mldsa44-ed25519|mldsa87-p384]' >&2\nexit 1\n"), 0700))
	t.Setenv("PATH", bin)
	must.NoError(t, os.WriteFile(filepath.Join(s.keyDir, "id_mldsa44_ed25519"), []byte("existing"), 0600))

	keys := s.rootKeys(t.Context())
	check.DeepEqual(t, keys, []rootSSHKey{
		{KeyType: "ed25519", Filename: "id_ed25519", CanGenerate: true},
		{KeyType: "rsa", Filename: "id_rsa", CanGenerate: true},
		{KeyType: "mldsa44-ed25519", Filename: "id_mldsa44_ed25519", Exists: true},
		{KeyType: "mldsa87-p384", Filename: "id_mldsa87_p384", CanGenerate: true},
	})

	for _, body := range []string{`{"key_type":"mldsa44-ed25519","overwrite":true}`, `{"key_type":"../unexpected"}`} {
		w := httptest.NewRecorder()
		req := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		router.ServeHTTP(w, req)
		check.Equal(t, w.Code, http.StatusUnprocessableEntity)
	}
	w := httptest.NewRecorder()
	router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/?key_type=mldsa44-ed25519", nil))
	check.Equal(t, w.Code, http.StatusOK)
	check.Contains(t, w.Body.String(), "existing")
	check.Equal(t, w.Header().Get("Cache-Control"), "no-store")
}

func TestSSHRootKeyGeneration(t *testing.T) {
	if _, err := exec.LookPath("ssh-keygen"); err != nil {
		t.Skip("ssh-keygen not installed")
	}
	s, router := newSSHKeyService(t)
	must.NoError(t, os.WriteFile(filepath.Join(s.keyDir, "authorized_keys"), []byte("keep"), 0600))
	var previous string
	for _, key := range s.rootKeys(t.Context()) {
		t.Run(key.KeyType, func(t *testing.T) {
			if !key.CanGenerate {
				t.Skip("not supported by host OpenSSH")
			}
			handle := func(method, path, body string, status int) string {
				t.Helper()
				w := httptest.NewRecorder()
				req := httptest.NewRequest(method, path, strings.NewReader(body))
				req.Header.Set("Content-Type", "application/json")
				router.ServeHTTP(w, req)
				must.Equal(t, w.Code, status)
				var response Envelope[string]
				must.NoError(t, json.Unmarshal(w.Body.Bytes(), &response))
				return response.Data
			}

			body := `{"key_type":"` + key.KeyType + `"}`
			value := handle(http.MethodPost, "/", body, http.StatusOK)
			must.NotEmpty(t, value)
			check.True(t, value == handle(http.MethodGet, "/?key_type="+key.KeyType, "", http.StatusOK))
			path := filepath.Join(s.keyDir, key.Filename)
			st, err := os.Stat(path)
			must.NoError(t, err)
			check.Equal(t, st.Mode().Perm(), os.FileMode(0600))
			pub, err := os.ReadFile(path + ".pub")
			must.NoError(t, err)
			check.True(t, bytes.HasPrefix(pub, []byte("ssh-"+key.KeyType+" ")))
			authorized, err := os.ReadFile(filepath.Join(s.keyDir, "authorized_keys"))
			must.NoError(t, err)
			check.True(t, bytes.HasPrefix(authorized, []byte("keep\n")))
			check.True(t, bytes.Contains(authorized, pub))
			if key.KeyType != "mldsa87-p384" {
				signer, err := ssh.ParsePrivateKey([]byte(value))
				must.NoError(t, err)
				check.Equal(t, signer.PublicKey().Type(), "ssh-"+key.KeyType)
			}
			handle(http.MethodPost, "/", body, http.StatusConflict)
			if key.KeyType == "ed25519" {
				previous = handle(http.MethodPost, "/", `{"key_type":"ed25519","overwrite":true}`, http.StatusOK)
				check.True(t, value != previous)
			}
			if previous != "" {
				check.True(t, previous == handle(http.MethodGet, "/", "", http.StatusOK))
			}
		})
	}
}

func TestSSHRootKeyRollback(t *testing.T) {
	s, _ := newSSHKeyService(t)
	tmp := t.TempDir()
	key := rootSSHKey{Filename: "id_ed25519", Exists: true}
	// 在更新授权文件时强制失败
	must.NoError(t, os.Mkdir(filepath.Join(s.keyDir, "authorized_keys"), 0700))
	for _, name := range []string{key.Filename, key.Filename + ".pub"} {
		must.NoError(t, os.WriteFile(filepath.Join(s.keyDir, name), []byte("old"), 0600))
		must.NoError(t, os.WriteFile(filepath.Join(tmp, name), []byte("new"), 0600))
	}
	check.Error(t, s.installRootKey(tmp, key, []byte("new")))
	for _, name := range []string{key.Filename, key.Filename + ".pub"} {
		got, err := os.ReadFile(filepath.Join(s.keyDir, name))
		must.NoError(t, err)
		check.Equal(t, string(got), "old")
	}
}
