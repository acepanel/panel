package service

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/io"
	panelos "github.com/acepanel/panel/v3/pkg/os"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/ssh"
	"github.com/acepanel/panel/v3/pkg/systemctl"
)

type ToolboxSSHService struct {
	t        *gotext.Locale
	log      *slog.Logger
	service  string
	firewall firewall.Firewall
	keyDir   string
}

func NewToolboxSSHService(t *gotext.Locale, log *slog.Logger) *ToolboxSSHService {
	// Debian 与 Ubuntu 的服务名为 ssh
	service := "sshd"
	if panelos.IsDebian() || panelos.IsUbuntu() {
		service = "ssh"
	}
	return &ToolboxSSHService{
		t:        t,
		log:      log,
		service:  service,
		firewall: firewall.NewFirewall(),
		keyDir:   "/root/.ssh",
	}
}

func (s *ToolboxSSHService) GetInfo(w http.ResponseWriter, r *http.Request) {
	config, err := ssh.ReadServerConfig()
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to read sshd_config: %v", err))
		return
	}

	s.log.Info(s.t.Get("ssh server config viewed"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("service", s.service))
	Success(w, chix.M{
		"service":       s.service,
		"port":          config.Port,
		"password_auth": config.PasswordAuth,
		"pubkey_auth":   config.PubkeyAuth,
		"root_login":    config.RootLogin,
		"root_keys":     s.rootKeys(r.Context()),
	})
}

func (s *ToolboxSSHService) UpdatePort(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHPort](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	// 修改端口前须先放行新端口
	running, err := s.firewall.Status(r.Context())
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if running {
		if err = s.firewall.Port(r.Context(), firewall.FireInfo{
			Type:      firewall.TypeNormal,
			PortStart: req.Port,
			PortEnd:   req.Port,
			Protocol:  firewall.ProtocolTCP,
			Strategy:  firewall.StrategyAccept,
			Direction: firewall.DirectionIn,
		}, firewall.OperationAdd); err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("failed to update firewall rule: %v", err))
			return
		}
	}

	if err = ssh.SetServerOption("Port", cast.ToString(req.Port)); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to update SSH port: %v", err))
		return
	}

	if err = ssh.ApplyServerPort(r.Context(), s.service, req.Port); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to update SSH port: %v", err))
		return
	}

	s.log.Info(s.t.Get("ssh server port updated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Uint64("port", uint64(req.Port)), slog.Bool("firewall_allowed", running))
	Success(w, nil)
}

func (s *ToolboxSSHService) UpdatePasswordAuth(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHPasswordAuth](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	value := "no"
	if req.Enabled {
		value = "yes"
	}

	if err = ssh.SetServerOption("PasswordAuthentication", value); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to update password authentication: %v", err))
		return
	}

	if err = systemctl.Restart(r.Context(), s.service); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("ssh server password auth updated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Bool("enabled", req.Enabled))
	Success(w, nil)
}

func (s *ToolboxSSHService) UpdatePubKeyAuth(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHPubKeyAuth](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	value := "no"
	if req.Enabled {
		value = "yes"
	}

	if err = ssh.SetServerOption("PubkeyAuthentication", value); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to update pubkey authentication: %v", err))
		return
	}

	if err = systemctl.Restart(r.Context(), s.service); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("ssh server pubkey auth updated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Bool("enabled", req.Enabled))
	Success(w, nil)
}

func (s *ToolboxSSHService) UpdateRootLogin(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHRootLogin](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = ssh.SetServerOption("PermitRootLogin", req.Mode); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to update root login setting: %v", err))
		return
	}

	if err = systemctl.Restart(r.Context(), s.service); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("ssh server root login updated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("mode", req.Mode))
	Success(w, nil)
}

func (s *ToolboxSSHService) UpdateRootPassword(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHRootPassword](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	// 密码经标准输入传递，不经过 shell
	cmd := shell.Command(r.Context(), "chpasswd")
	cmd.Stdin = strings.NewReader("root:" + req.Password + "\n")
	if output, err := cmd.CombinedOutput(); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to update root password: %v", fmt.Errorf("%w: %s", err, strings.TrimSpace(string(output)))))
		return
	}

	s.log.Info(s.t.Get("root password updated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("user", "root"))
	Success(w, nil)
}

// rootSSHKey 可生成的 Root 密钥类型
type rootSSHKey struct {
	KeyType  string `json:"key_type"`
	Filename string `json:"filename"`
	Exists   bool   `json:"exists"`
	args     []string
}

// rootKeys 列出已安装的 OpenSSH 支持的密钥类型，首项为默认值
func (s *ToolboxSSHService) rootKeys(ctx context.Context) []rootSSHKey {
	keys := []rootSSHKey{
		{KeyType: "ecdsa", Filename: "id_ecdsa", args: []string{"-b", "384"}},
		{KeyType: "ed25519", Filename: "id_ed25519"},
		{KeyType: "rsa", Filename: "id_rsa", args: []string{"-b", "4096"}},
	}
	output, _ := shell.Command(ctx, "ssh", "-Q", "key").Output()
	algorithms := strings.Fields(string(output))
	for _, keyType := range []string{"mldsa44-ed25519", "mldsa87-p384"} {
		if slices.Contains(algorithms, "ssh-"+keyType) {
			keys = append(keys, rootSSHKey{KeyType: keyType, Filename: "id_" + strings.ReplaceAll(keyType, "-", "_")})
		}
	}
	for i := range keys {
		keys[i].Exists = io.Exists(filepath.Join(s.keyDir, keys[i].Filename))
	}
	return keys
}

func (s *ToolboxSSHService) rootKey(ctx context.Context, keyType string) (rootSSHKey, error) {
	key, ok := lo.Find(s.rootKeys(ctx), func(key rootSSHKey) bool { return key.KeyType == keyType })
	if !ok {
		return key, errors.New(s.t.Get("this SSH key type is not supported by the installed OpenSSH tools"))
	}
	return key, nil
}

// GetRootKey 获取 Root 私钥
func (s *ToolboxSSHService) GetRootKey(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHRootKey](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	key, err := s.rootKey(r.Context(), req.KeyType)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	privateKey, err := io.Read(filepath.Join(s.keyDir, key.Filename))
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to read SSH private key: %v", err))
		return
	}

	s.log.Info(s.t.Get("root ssh key viewed"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("user", "root"), slog.String("key_type", key.KeyType))
	w.Header().Set("Cache-Control", "no-store")
	Success(w, privateKey)
}

// GenerateRootKey 生成 Root 密钥并授权登录
func (s *ToolboxSSHService) GenerateRootKey(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHGenerateRootKey](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	key, err := s.rootKey(r.Context(), req.KeyType)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	if key.Exists && !req.Overwrite {
		Error(w, http.StatusConflict, s.t.Get("SSH key already exists, confirm regeneration to replace it"))
		return
	}
	privateKey, err := s.generateRootKey(r.Context(), key)
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to generate SSH key: %v", err))
		return
	}

	s.log.Info(s.t.Get("root ssh key generated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("key_type", key.KeyType), slog.String("path", filepath.Join(s.keyDir, key.Filename)))
	w.Header().Set("Cache-Control", "no-store")
	Success(w, privateKey)
}

// generateRootKey 先授权新公钥再替换密钥文件，中途失败时旧密钥不受影响
func (s *ToolboxSSHService) generateRootKey(ctx context.Context, key rootSSHKey) (string, error) {
	if err := os.MkdirAll(s.keyDir, 0700); err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp(s.keyDir, ".keygen-")
	if err != nil {
		return "", err
	}
	defer func() { _ = os.RemoveAll(tmp) }()

	file := filepath.Join(tmp, key.Filename)
	args := append([]string{"-q", "-t", key.KeyType, "-f", file, "-N", ""}, key.args...)
	if out, err := shell.Command(ctx, "ssh-keygen", args...).CombinedOutput(); err != nil {
		return "", fmt.Errorf("%w: %s", err, strings.TrimSpace(string(out)))
	}
	privateKey, err := io.Read(file)
	if err != nil {
		return "", err
	}
	publicKey, err := io.Read(file + ".pub")
	if err != nil {
		return "", err
	}

	if err = s.authorize(publicKey); err != nil {
		return "", err
	}
	for _, name := range []string{key.Filename, key.Filename + ".pub"} {
		if err = os.Rename(filepath.Join(tmp, name), filepath.Join(s.keyDir, name)); err != nil {
			return "", err
		}
	}
	return privateKey, nil
}

// authorize 把公钥追加到 authorized_keys
func (s *ToolboxSSHService) authorize(publicKey string) error {
	path := filepath.Join(s.keyDir, "authorized_keys")
	if content, _ := io.Read(path); content != "" && !strings.HasSuffix(content, "\n") {
		publicKey = "\n" + publicKey
	}
	file, err := os.OpenFile(path, os.O_APPEND|os.O_CREATE|os.O_WRONLY, 0600)
	if err != nil {
		return err
	}
	_, err = file.WriteString(publicKey)
	return errors.Join(err, file.Close())
}
