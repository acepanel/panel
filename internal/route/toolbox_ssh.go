package route

import (
	"net/http"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/internal/service"
)

func ToolboxSSHRoutes(toolboxSSHService *service.ToolboxSSHService) Endpoints {
	svc := toolboxSSHService

	return Endpoints{
		{Method: http.MethodGet, Path: "/api/toolbox_ssh/info", Handler: svc.GetInfo},
		{Method: http.MethodPost, Path: "/api/toolbox_ssh/port", Handler: svc.UpdatePort},
		{Method: http.MethodPost, Path: "/api/toolbox_ssh/password_auth", Handler: svc.UpdatePasswordAuth},
		{Method: http.MethodPost, Path: "/api/toolbox_ssh/pubkey_auth", Handler: svc.UpdatePubKeyAuth},
		{Method: http.MethodPost, Path: "/api/toolbox_ssh/root_login", Handler: svc.UpdateRootLogin},
		{Method: http.MethodPost, Path: "/api/toolbox_ssh/root_password", Handler: svc.UpdateRootPassword},
		{Method: http.MethodGet, Path: "/api/toolbox_ssh/root_key", Handler: svc.GetRootKey, Summary: "读取指定类型的 Root SSH 私钥", Tags: []string{"工具箱"}, Document: Describe[request.ToolboxSSHRootKey, service.Envelope[string]]()},
		{Method: http.MethodPost, Path: "/api/toolbox_ssh/root_key", Handler: svc.GenerateRootKey, Summary: "生成指定类型的 Root SSH 密钥", Tags: []string{"工具箱"}, Document: Describe[request.ToolboxSSHGenerateRootKey, service.Envelope[string]]()},
	}
}
