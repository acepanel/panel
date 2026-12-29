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
	"sync"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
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
	keyMu    sync.Mutex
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

type rootSSHKey struct {
	KeyType     string `json:"key_type"`
	Filename    string `json:"filename"`
	Exists      bool   `json:"exists"`
	CanGenerate bool   `json:"can_generate"`
}

func (s *ToolboxSSHService) rootKeyFiles() []rootSSHKey {
	keys := []rootSSHKey{
		{KeyType: "ed25519", Filename: "id_ed25519"},
		{KeyType: "rsa", Filename: "id_rsa"},
		{KeyType: "mldsa44-ed25519", Filename: "id_mldsa44_ed25519"},
		{KeyType: "mldsa87-p384", Filename: "id_mldsa87_p384"},
	}
	for i := range keys {
		keys[i].Exists = io.Exists(filepath.Join(s.keyDir, keys[i].Filename))
	}
	return keys
}

func (s *ToolboxSSHService) rootKeys(ctx context.Context) []rootSSHKey {
	output, _ := shell.Command(ctx, "ssh", "-Q", "key").Output()
	algorithms := strings.Fields(string(output))
	// ssh-keygen 将支持的类型写到标准错误，并以非零状态退出
	output, _ = shell.Command(ctx, "ssh-keygen", "-?").CombinedOutput()
	usage := string(output)
	keys := s.rootKeyFiles()
	for i, key := range keys {
		// 复合密钥精确匹配，排除旧版带 @openssh.com 后缀的实验格式
		supported := slices.Contains(algorithms, "ssh-"+key.KeyType) ||
			(len(algorithms) == 0 && !strings.HasPrefix(key.KeyType, "mldsa"))
		keys[i].CanGenerate = supported && strings.Contains(usage, key.KeyType)
	}
	return keys
}

// GetRootKey 未指定类型时沿用原有密钥优先顺序
func (s *ToolboxSSHService) GetRootKey(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHRootKey](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	for _, key := range s.rootKeyFiles() {
		if !key.Exists || (req.KeyType != "" && key.KeyType != req.KeyType) {
			continue
		}
		privateKey, err := io.Read(filepath.Join(s.keyDir, key.Filename))
		if err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("failed to read SSH private key: %v", err))
			return
		}
		s.log.Info(s.t.Get("root ssh key viewed"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("user", "root"), slog.String("key_type", key.KeyType))
		Success(w, privateKey)
		return
	}
	Success(w, "")
}

func (s *ToolboxSSHService) GenerateRootKey(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSSHGenerateRootKey](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if req.KeyType == "" {
		req.KeyType, req.Overwrite = "ed25519", false
	}
	s.keyMu.Lock()
	defer s.keyMu.Unlock()
	for _, key := range s.rootKeys(r.Context()) {
		if !key.CanGenerate || req.KeyType != key.KeyType {
			continue
		}
		path := filepath.Join(s.keyDir, key.Filename)
		if !key.Exists && io.Exists(path+".pub") {
			Error(w, http.StatusConflict, s.t.Get("a public key already exists at %s, move it before generating a new key", path+".pub"))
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
		s.log.Info(s.t.Get("root ssh key generated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("key_type", key.KeyType), slog.String("path", path))
		w.Header().Set("Cache-Control", "no-store")
		Success(w, privateKey)
		return
	}
	Error(w, http.StatusUnprocessableEntity, s.t.Get("this SSH key type is not supported by the installed OpenSSH tools"))
}

func (s *ToolboxSSHService) generateRootKey(ctx context.Context, key rootSSHKey) (string, error) {
	if err := os.MkdirAll(s.keyDir, 0700); err != nil {
		return "", err
	}
	if err := os.Chmod(s.keyDir, 0700); err != nil {
		return "", err
	}
	tmp, err := os.MkdirTemp(s.keyDir, ".keygen-")
	if err != nil {
		return "", err
	}
	defer func() { _ = os.RemoveAll(tmp) }()

	// 在临时目录生成并确认公钥类型，避免失败时覆盖已有密钥
	file := filepath.Join(tmp, key.Filename)
	args := []string{"-q", "-t", key.KeyType, "-f", file, "-N", ""}
	if key.KeyType == "rsa" {
		args = append(args, "-b", "4096")
	}
	if out, err := shell.Command(ctx, "ssh-keygen", args...).CombinedOutput(); err != nil {
		return "", fmt.Errorf("%w: %s", err, strings.TrimSpace(string(out)))
	}
	pubKey, err := io.Read(file + ".pub")
	if err != nil {
		return "", err
	}
	if !strings.HasPrefix(pubKey, "ssh-"+key.KeyType+" ") {
		return "", errors.New(s.t.Get("unexpected SSH public key type"))
	}
	privateKey, err := io.Read(file)
	if err != nil {
		return "", err
	}
	authorized := filepath.Join(s.keyDir, "authorized_keys")
	content, err := io.Read(authorized)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return "", err
	}
	if content != "" && !strings.HasSuffix(content, "\n") {
		content += "\n"
	}
	if err = s.installRootKey(tmp, key, []byte(content+pubKey)); err != nil {
		return "", err
	}
	return privateKey, nil
}

// 新建密钥不能覆盖同名文件，重生成时暂存原文件以便授权失败后回滚
func (s *ToolboxSSHService) installRootKey(tmp string, key rootSSHKey, authorized []byte) (err error) {
	for _, name := range []string{key.Filename, key.Filename + ".pub"} {
		src, dst := filepath.Join(tmp, name), filepath.Join(s.keyDir, name)
		previous := src + ".old"
		replace := key.Exists && io.Exists(dst)
		if replace {
			if err = os.Link(dst, previous); err != nil {
				return err
			}
			err = os.Rename(src, dst)
		} else {
			err = os.Link(src, dst)
		}
		if err != nil {
			return err
		}
		defer func() {
			if err == nil {
				return
			}
			if replace {
				err = errors.Join(err, os.Rename(previous, dst))
			} else {
				err = errors.Join(err, os.Remove(dst))
			}
		}()
	}
	return io.WritePrivate(filepath.Join(s.keyDir, "authorized_keys"), authorized)
}
