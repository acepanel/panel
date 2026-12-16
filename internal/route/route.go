package route

import (
	"net/http"
	"runtime/debug"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/libtnb/validator"
	"github.com/libtnb/validator/contrib/openapi"

	"github.com/acepanel/panel/v3/internal/middleware"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/config"
)

// Services 路由所需的全部服务
type Services struct {
	Alert                 *service.AlertService
	App                   *service.AppService
	Backup                *service.BackupService
	BackupStorage         *service.BackupStorageService
	Cert                  *service.CertService
	CertAccount           *service.CertAccountService
	CertDNS               *service.CertDNSService
	Container             *service.ContainerService
	ContainerCompose      *service.ContainerComposeService
	ContainerImage        *service.ContainerImageService
	ContainerNetwork      *service.ContainerNetworkService
	ContainerVolume       *service.ContainerVolumeService
	Cron                  *service.CronService
	Database              *service.DatabaseService
	DatabaseElasticsearch *service.DatabaseElasticsearchService
	DatabaseRedis         *service.DatabaseRedisService
	DatabaseServer        *service.DatabaseServerService
	DatabaseUser          *service.DatabaseUserService
	Environment           *service.EnvironmentService
	EnvironmentPHP        *service.EnvironmentPHPService
	File                  *service.FileService
	FileShare             *service.FileShareService
	FileFavorite          *service.FileFavoriteService
	Firewall              *service.FirewallService
	FirewallScan          *service.FirewallScanService
	FirewallSubscription  *service.FirewallSubscriptionService
	Home                  *service.HomeService
	Log                   *service.LogService
	Monitor               *service.MonitorService
	Notify                *service.NotifyService
	Process               *service.ProcessService
	Project               *service.ProjectService
	Safe                  *service.SafeService
	Setting               *service.SettingService
	SSH                   *service.SSHService
	Systemctl             *service.SystemctlService
	Tamper                *service.TamperService
	Task                  *service.TaskService
	Template              *service.TemplateService
	ToolboxBenchmark      *service.ToolboxBenchmarkService
	ToolboxDisk           *service.ToolboxDiskService
	ToolboxLog            *service.ToolboxLogService
	ToolboxMigration      *service.ToolboxMigrationService
	ToolboxNetwork        *service.ToolboxNetworkService
	ToolboxSSH            *service.ToolboxSSHService
	ToolboxSystem         *service.ToolboxSystemService
	User                  *service.UserService
	UserPasskey           *service.UserPasskeyService
	UserToken             *service.UserTokenService
	WebHook               *service.WebHookService
	Website               *service.WebsiteService
	WebsiteStat           *service.WebsiteStatService
	Ws                    *service.WsService
}

// ThrottleRule 端点级限流规则
type ThrottleRule struct {
	Tokens   uint64
	Interval time.Duration
}

// Documentation 将端点登记到 OpenAPI 生成器
type Documentation func(g *openapi.Generator, method, path, summary string, tags []string) error

// Describe 按请求与响应类型登记文档，状态码为 200
func Describe[Request, Response any]() Documentation {
	return func(g *openapi.Generator, method, path, summary string, tags []string) error {
		return g.Add[Request](method, path,
			openapi.WithSummary(summary),
			openapi.WithTags(tags...),
			openapi.WithResponse[Response](http.StatusOK),
		)
	}
}

// DescribeReq 登记只有请求体的端点
func DescribeReq[Request any]() Documentation {
	return Describe[Request, openapi.NoBody]()
}

// DescribeResp 登记只有响应体的端点
func DescribeResp[Response any]() Documentation {
	return Describe[openapi.NoBody, Response]()
}

// Endpoint HTTP 端点，无 Document 时不生成文档
type Endpoint struct {
	Method   string
	Path     string // 绝对路径，如 /api/users
	Handler  http.HandlerFunc
	Summary  string
	Tags     []string
	Document Documentation
	Public   bool          // 免登录
	Throttle *ThrottleRule // 非 nil 时启用端点级限流
}

// Endpoints 一个模块的端点集合
type Endpoints []Endpoint

func NewEndpoints(s *Services) []Endpoints {
	return []Endpoints{
		UserRoutes(s.UserPasskey, s.User),
		UserPasskeyRoutes(s.UserPasskey),
		UserTokenRoutes(s.UserToken),
		SafeRoutes(s.Safe),
		TaskRoutes(s.Task),
		HomeRoutes(s.Home),
		WebsiteRoutes(s.Website),
		WebsiteStatRoutes(s.WebsiteStat),
		ProjectRoutes(s.Project),
		DatabaseRoutes(s.Database),
		DatabaseServerRoutes(s.DatabaseServer),
		DatabaseUserRoutes(s.DatabaseUser),
		DatabaseRedisRoutes(s.DatabaseRedis),
		DatabaseElasticsearchRoutes(s.DatabaseElasticsearch),
		CertRoutes(s.CertAccount, s.CertDNS, s.Cert),
		BackupRoutes(s.Backup),
		BackupStorageRoutes(s.BackupStorage),
		AppRoutes(s.App),
		EnvironmentRoutes(s.EnvironmentPHP, s.Environment),
		ContainerRoutes(s.ContainerCompose, s.ContainerImage, s.ContainerNetwork, s.Container, s.ContainerVolume),
		FileRoutes(s.File),
		FileShareRoutes(s.FileShare),
		FileFavoriteRoutes(s.FileFavorite),
		CronRoutes(s.Cron),
		ProcessRoutes(s.Process),
		FirewallRoutes(s.FirewallScan, s.Firewall, s.FirewallSubscription),
		SSHRoutes(s.SSH),
		SystemctlRoutes(s.Systemctl),
		SettingRoutes(s.Setting),
		LogRoutes(s.Log),
		MonitorRoutes(s.Monitor),
		WebHookRoutes(s.WebHook),
		NotifyRoutes(s.Notify),
		AlertRoutes(s.Alert),
		TemplateRoutes(s.Template),
		ToolboxNetworkRoutes(s.ToolboxNetwork),
		ToolboxSystemRoutes(s.ToolboxSystem),
		ToolboxBenchmarkRoutes(s.ToolboxBenchmark),
		ToolboxSSHRoutes(s.ToolboxSSH),
		ToolboxDiskRoutes(s.ToolboxDisk),
		ToolboxLogRoutes(s.ToolboxLog),
		ToolboxMigrationRoutes(s.ToolboxMigration),
		TamperRoutes(s.Tamper),
		WsRoutes(s.ToolboxMigration, s.Ws),
	}
}

// HTTP 将全部端点注册到 r
func HTTP(conf *config.Config, groups []Endpoints, r chi.Router) {
	for _, endpoints := range groups {
		for _, e := range endpoints {
			if e.Throttle != nil {
				r.With(middleware.Throttle(conf, e.Throttle.Tokens, e.Throttle.Interval)).Method(e.Method, e.Path, e.Handler)
			} else {
				r.Method(e.Method, e.Path, e.Handler)
			}
		}
	}
}

// PublicPaths 返回去重后的免登录路径
func PublicPaths(groups []Endpoints) []string {
	seen := make(map[string]struct{})
	paths := make([]string, 0)
	for _, endpoints := range groups {
		for _, e := range endpoints {
			if !e.Public {
				continue
			}
			if _, ok := seen[e.Path]; ok {
				continue
			}
			seen[e.Path] = struct{}{}
			paths = append(paths, e.Path)
		}
	}

	return paths
}

// SpecJSON 生成 OpenAPI 3 文档
func SpecJSON(groups []Endpoints, title string, v *validator.Validator) ([]byte, error) {
	g, err := openapi.New(title, buildVersion(),
		openapi.WithValidator(v),
		openapi.WithSchema[time.Time](&openapi.Schema{Type: "string", Format: "date-time"}),
	)
	if err != nil {
		return nil, err
	}

	for _, endpoints := range groups {
		for _, e := range endpoints {
			if e.Document == nil {
				continue
			}
			if err = e.Document(g, e.Method, e.Path, e.Summary, e.Tags); err != nil {
				return nil, err
			}
		}
	}

	return g.JSON()
}

func buildVersion() string {
	if info, ok := debug.ReadBuildInfo(); ok {
		if v := info.Main.Version; v != "" && v != "(devel)" {
			return v
		}
	}
	return "dev"
}
