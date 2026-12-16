package service

import (
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/leonelquinteros/gotext"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/types"
)

// environmentRuntime 语言环境的命令行入口
type environmentRuntime struct {
	binDir string
	bins   []string
}

var environmentRuntimes = map[string]environmentRuntime{
	"go":     {binDir: "bin", bins: []string{"go", "gofmt"}},
	"python": {binDir: "bin", bins: []string{"python3", "pip3"}},
	"nodejs": {binDir: "bin", bins: []string{"node", "npm", "npx", "corepack"}},
	"java":   {binDir: "bin", bins: []string{"java", "javac", "jar", "jshell"}},
	"dotnet": {bins: []string{"dotnet"}},
	"php":    {binDir: "bin", bins: []string{"php"}},
}

// environmentMirror 包管理器读写镜像源的命令，地址直接拼在 set 后
type environmentMirror struct {
	bin      string
	get      string
	set      string
	fallback string
	logKey   string
	redact   func(string) string
}

var environmentMirrors = map[string]environmentMirror{
	"go":     {bin: "go", get: "env GOPROXY", set: "env -w GOPROXY=", fallback: "https://proxy.golang.org,direct", logKey: "proxy", redact: redactProxyList},
	"python": {bin: "pip3", get: "config --global get global.index-url", set: "config --global set global.index-url ", fallback: "https://pypi.org/simple", logKey: "mirror", redact: redactURL},
	"nodejs": {bin: "npm", get: "config get --global registry", set: "config set --global registry ", fallback: "https://registry.npmjs.org/", logKey: "registry", redact: redactURL},
}

type EnvironmentService struct {
	t               *gotext.Locale
	log             *slog.Logger
	environmentRepo *biz.EnvironmentUsecase
}

func NewEnvironmentService(
	environmentUsecase *biz.EnvironmentUsecase,
	t *gotext.Locale,
	log *slog.Logger,
) *EnvironmentService {
	return &EnvironmentService{
		t:               t,
		log:             log,
		environmentRepo: environmentUsecase,
	}
}

func (s *EnvironmentService) Types(w http.ResponseWriter, r *http.Request) {
	Success(w, s.environmentRepo.Types())
}

func (s *EnvironmentService) List(w http.ResponseWriter, r *http.Request) {
	typ := r.URL.Query().Get("type")
	query := strings.ToLower(r.URL.Query().Get("query"))
	onlyInstalled := r.URL.Query().Get("installed") == "true"
	all := s.environmentRepo.All()
	environments := make([]types.EnvironmentDetail, 0)
	for _, item := range all {
		if typ != "" && !strings.EqualFold(item.Type, typ) {
			continue
		}
		if query != "" &&
			!strings.Contains(strings.ToLower(item.Name), query) &&
			!strings.Contains(strings.ToLower(item.Description), query) {
			continue
		}
		installed := s.environmentRepo.IsInstalled(item.Type, item.Slug)
		if onlyInstalled && !installed {
			continue
		}
		var installedVersion string
		if installed {
			installedVersion = s.environmentRepo.InstalledVersion(r.Context(), item.Type, item.Slug)
		}
		environments = append(environments, types.EnvironmentDetail{
			Type:             item.Type,
			Name:             item.Name,
			Description:      item.Description,
			Slug:             item.Slug,
			Version:          item.Version,
			InstalledVersion: installedVersion,
			Installed:        installed,
			HasUpdate:        installed && item.Version != "" && installedVersion != "" && item.Version != installedVersion,
			CustomSupported:  biz.CustomCompileEnv(item.Type),
		})
	}

	s.log.Info(s.t.Get("environment list viewed"), slog.String("type", biz.OperationTypeEnvironment), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("environment_type", typ), slog.String("query", query), slog.Bool("installed", onlyInstalled))

	Success(w, environments)
}

func (s *EnvironmentService) Install(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.EnvironmentAction](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.environmentRepo.Install(r.Context(), req.Type, req.Slug); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

func (s *EnvironmentService) Uninstall(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.EnvironmentAction](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.environmentRepo.Uninstall(r.Context(), req.Type, req.Slug); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

func (s *EnvironmentService) Update(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.EnvironmentAction](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.environmentRepo.Update(r.Context(), req.Type, req.Slug); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, nil)
}

func (s *EnvironmentService) IsInstalled(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.EnvironmentAction](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	installed := s.environmentRepo.IsInstalled(req.Type, req.Slug)
	Success(w, installed)
}

func (s *EnvironmentService) SetGoCli(w http.ResponseWriter, r *http.Request) {
	s.setCli(w, r, "go")
}

func (s *EnvironmentService) GetGoProxy(w http.ResponseWriter, r *http.Request) {
	s.getMirror(w, r, "go", s.t.Get("go proxy viewed"))
}

func (s *EnvironmentService) SetGoProxy(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.EnvironmentProxy](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	s.setMirror(w, r, "go", req.Slug, req.Proxy, s.t.Get("go proxy set"))
}

func (s *EnvironmentService) SetJavaCli(w http.ResponseWriter, r *http.Request) {
	s.setCli(w, r, "java")
}

func (s *EnvironmentService) SetNodejsCli(w http.ResponseWriter, r *http.Request) {
	s.setCli(w, r, "nodejs")
}

func (s *EnvironmentService) GetNodejsRegistry(w http.ResponseWriter, r *http.Request) {
	s.getMirror(w, r, "nodejs", s.t.Get("nodejs registry viewed"))
}

func (s *EnvironmentService) SetNodejsRegistry(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.EnvironmentRegistry](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	s.setMirror(w, r, "nodejs", req.Slug, req.Registry, s.t.Get("nodejs registry set"))
}

func (s *EnvironmentService) SetPythonCli(w http.ResponseWriter, r *http.Request) {
	s.setCli(w, r, "python")
}

func (s *EnvironmentService) GetPythonMirror(w http.ResponseWriter, r *http.Request) {
	s.getMirror(w, r, "python", s.t.Get("python mirror viewed"))
}

func (s *EnvironmentService) SetPythonMirror(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.EnvironmentMirror](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	s.setMirror(w, r, "python", req.Slug, req.Mirror, s.t.Get("python mirror set"))
}

func (s *EnvironmentService) SetDotnetCli(w http.ResponseWriter, r *http.Request) {
	s.setCli(w, r, "dotnet")
}

func (s *EnvironmentService) setCli(w http.ResponseWriter, r *http.Request, typ string) {
	slug, ok := s.installedSlug(w, r, typ)
	if !ok {
		return
	}

	binPath, err := linkEnvironmentCLI(typ, slug)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("environment cli set"), slog.String("type", biz.OperationTypeEnvironment), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("environment_type", typ), slog.String("slug", slug), slog.String("bin_path", binPath))

	Success(w, nil)
}

// getMirror 读取镜像源，logMsg 须已翻译
func (s *EnvironmentService) getMirror(w http.ResponseWriter, r *http.Request, typ, logMsg string) {
	slug, ok := s.installedSlug(w, r, typ)
	if !ok {
		return
	}

	mirror := environmentMirrors[typ]
	value, err := shell.Execf(r.Context(), "%s %s", filepath.Join(environmentBinPath(typ, slug), mirror.bin), mirror.get)
	if err != nil {
		value = mirror.fallback
	}

	s.log.Info(logMsg, slog.String("type", biz.OperationTypeEnvironment), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("slug", slug))

	Success(w, strings.TrimSpace(value))
}

func (s *EnvironmentService) setMirror(w http.ResponseWriter, r *http.Request, typ, slug, value, logMsg string) {
	if !s.installed(w, typ, slug) {
		return
	}

	mirror := environmentMirrors[typ]
	if _, err := shell.Execf(r.Context(), "%s %s%s", filepath.Join(environmentBinPath(typ, slug), mirror.bin), mirror.set, shell.Quote(value)); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(logMsg, slog.String("type", biz.OperationTypeEnvironment), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("slug", slug), slog.String(mirror.logKey, mirror.redact(value)))

	Success(w, nil)
}

// installedSlug 返回已安装的版本，失败时已写入响应
func (s *EnvironmentService) installedSlug(w http.ResponseWriter, r *http.Request, typ string) (string, bool) {
	req, err := Bind[request.EnvironmentSlug](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return "", false
	}

	return req.Slug, s.installed(w, typ, req.Slug)
}

// installed 版本未安装时写入错误响应
func (s *EnvironmentService) installed(w http.ResponseWriter, typ, slug string) bool {
	if s.environmentRepo.IsInstalled(typ, slug) {
		return true
	}

	var msg string
	switch typ {
	case "go":
		msg = s.t.Get("Go-%s is not installed", slug)
	case "python":
		msg = s.t.Get("Python-%s is not installed", slug)
	case "nodejs":
		msg = s.t.Get("Node.js-%s is not installed", slug)
	case "java":
		msg = s.t.Get("Java-%s is not installed", slug)
	case "dotnet":
		msg = s.t.Get(".NET-%s is not installed", slug)
	}
	Error(w, http.StatusUnprocessableEntity, "%s", msg)
	return false
}

func environmentBinPath(typ, slug string) string {
	return filepath.Join(app.Root, "server", typ, slug, environmentRuntimes[typ].binDir)
}

// linkEnvironmentCLI 把可执行文件链接到 /usr/local/bin
func linkEnvironmentCLI(typ, slug string) (string, error) {
	binPath := environmentBinPath(typ, slug)
	for _, name := range environmentRuntimes[typ].bins {
		link := filepath.Join("/usr/local/bin", name)
		_ = os.Remove(link)
		if err := os.Symlink(filepath.Join(binPath, name), link); err != nil {
			return binPath, err
		}
	}
	return binPath, nil
}

// redactURL 去掉 URL 中的账号密码
func redactURL(raw string) string {
	u, err := url.Parse(raw)
	if err != nil {
		return ""
	}
	u.User = nil
	return u.String()
}

// redactProxyList 逐个脱敏 GOPROXY 中的地址
func redactProxyList(raw string) string {
	return regexp.MustCompile(`[^,|]+`).ReplaceAllStringFunc(raw, redactURL)
}
