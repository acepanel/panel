package service

import (
	"fmt"
	"log/slog"
	"net/http"
	"strings"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/os"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/ssh"
	"github.com/acepanel/panel/v3/pkg/systemctl"
)

type ToolboxSSHService struct {
	t        *gotext.Locale
	log      *slog.Logger
	service  string
	firewall firewall.Firewall
}

func NewToolboxSSHService(t *gotext.Locale, log *slog.Logger) *ToolboxSSHService {
	// Debian 与 Ubuntu 的服务名为 ssh
	service := "sshd"
	if os.IsDebian() || os.IsUbuntu() {
		service = "ssh"
	}
	return &ToolboxSSHService{
		t:        t,
		log:      log,
		service:  service,
		firewall: firewall.NewFirewall(),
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

// GetRootKey 获取 Root 私钥
func (s *ToolboxSSHService) GetRootKey(w http.ResponseWriter, r *http.Request) {
	var privateKey string

	if io.Exists("/root/.ssh/id_ed25519") {
		privateKey, _ = io.Read("/root/.ssh/id_ed25519")
	} else if io.Exists("/root/.ssh/id_rsa") {
		privateKey, _ = io.Read("/root/.ssh/id_rsa")
	}

	s.log.Info(s.t.Get("root ssh key viewed"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("user", "root"))
	Success(w, strings.TrimSpace(privateKey))
}

func (s *ToolboxSSHService) GenerateRootKey(w http.ResponseWriter, r *http.Request) {
	if _, err := shell.Execf(r.Context(), "mkdir -p /root/.ssh && chmod 700 /root/.ssh"); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to create .ssh directory: %v", err))
		return
	}

	keyType := "ed25519"
	if _, err := shell.Execf(r.Context(), `yes 'y' | ssh-keygen -t ed25519 -f /root/.ssh/id_ed25519 -N ""`); err != nil {
		keyType = "rsa"
		if _, err = shell.Execf(r.Context(), `yes 'y' | ssh-keygen -t rsa -b 4096 -f /root/.ssh/id_rsa -N ""`); err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("failed to generate SSH key: %v", err))
			return
		}
	}

	var pubKey, privateKey string
	var err error
	if keyType == "ed25519" {
		pubKey, err = io.Read("/root/.ssh/id_ed25519.pub")
		if err == nil {
			privateKey, _ = io.Read("/root/.ssh/id_ed25519")
		}
	} else {
		pubKey, err = io.Read("/root/.ssh/id_rsa.pub")
		if err == nil {
			privateKey, _ = io.Read("/root/.ssh/id_rsa")
		}
	}

	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to read generated key: %v", err))
		return
	}

	pubKey = strings.TrimSpace(pubKey)
	privateKey = strings.TrimSpace(privateKey)
	authorizedKeysPath := "/root/.ssh/authorized_keys"
	authorizedKeys, _ := io.Read(authorizedKeysPath)

	if !strings.Contains(authorizedKeys, pubKey) {
		if authorizedKeys != "" && !strings.HasSuffix(authorizedKeys, "\n") {
			authorizedKeys += "\n"
		}
		authorizedKeys += pubKey + "\n"
		if err = io.Write(authorizedKeysPath, authorizedKeys, 0600); err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("failed to update authorized_keys: %v", err))
			return
		}
	}

	_ = systemctl.Restart(r.Context(), s.service)

	s.log.Info(s.t.Get("root ssh key generated"), slog.String("type", biz.OperationTypeSSH), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("key_type", keyType), slog.String("path", "/root/.ssh/id_"+keyType))
	Success(w, privateKey)
}
