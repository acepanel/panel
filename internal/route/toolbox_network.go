package route

import (
	"net/http"

	"github.com/acepanel/panel/v3/internal/service"
)

func ToolboxNetworkRoutes(toolboxNetworkService *service.ToolboxNetworkService) Endpoints {
	svc := toolboxNetworkService

	return Endpoints{
		{Method: http.MethodGet, Path: "/api/toolbox_network/list", Handler: svc.List},
		{Method: http.MethodGet, Path: "/api/toolbox_network/interfaces", Handler: svc.Interfaces},
		{Method: http.MethodPost, Path: "/api/toolbox_network/interfaces", Handler: svc.UpdateInterface},
		{Method: http.MethodPost, Path: "/api/toolbox_network/interfaces/confirm", Handler: svc.ConfirmInterface},
		{Method: http.MethodPost, Path: "/api/toolbox_network/interfaces/rollback", Handler: svc.RollbackInterface},
	}
}
