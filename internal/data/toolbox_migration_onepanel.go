package data

import (
	"context"
	"crypto/md5" //nolint:gosec
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	"github.com/spf13/cast"
	"resty.dev/v3"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/types"
)

type onePanelAdapter struct {
	t *gotext.Locale
	*migrationClient

	v1    bool
	known bool // 大版本已确定
}

func (a *onePanelAdapter) Probe(ctx context.Context) (*types.MigrationSource, error) {
	data, err := a.api(ctx, http.MethodPost, "/settings/search", nil)
	if err != nil {
		return nil, err
	}
	return &types.MigrationSource{Panel: "onepanel", Version: cast.ToString(cast.ToStringMap(data)["systemVersion"])}, nil
}

func (a *onePanelAdapter) Items(ctx context.Context) ([]types.MigrationItem, error) {
	websites, err := a.websiteItems(ctx)
	if err != nil {
		return nil, err
	}
	servers := a.databaseServers(ctx)
	return slices.Concat(websites, a.databaseItems(ctx, servers), a.databaseUserItems(ctx, servers)), nil
}

// websiteItems 列出网站，不支持的类型标记为阻断
func (a *onePanelAdapter) websiteItems(ctx context.Context) ([]types.MigrationItem, error) {
	// v1 只接受下划线写法的 orderBy
	data, err := a.api(ctx, http.MethodPost, "/websites/search", map[string]any{
		"page": 1, "pageSize": 10000, "name": "", "orderBy": "created_at", "order": "descending",
	})
	if err != nil {
		return nil, fmt.Errorf("load websites: %w", err)
	}

	runtimes := a.phpRuntimes(ctx)
	items := make([]types.MigrationItem, 0)
	for _, row := range a.rows(cast.ToStringMap(data)["items"]) {
		id := cast.ToString(row["id"])
		name := lo.CoalesceOrEmpty(cast.ToString(row["alias"]), cast.ToString(row["primaryDomain"]))
		if id == "" || name == "" {
			continue
		}
		item := types.MigrationItem{
			Key: biz.MigrationItemKey("website", id), Type: "website", Name: name,
			Status:     lo.Ternary(strings.EqualFold(cast.ToString(row["status"]), "running"), "running", "stopped"),
			TargetName: name, SourceID: id, SourcePath: cast.ToString(row["sitePath"]),
		}
		// 仅 PHP 运行环境可迁移，其余依赖容器编排
		switch typ := strings.ToLower(cast.ToString(row["type"])); typ {
		case "static":
			item.Subtype = "static"
		case "proxy":
			item.Subtype = "proxy"
		case "runtime":
			item.Subtype = "php"
			if !strings.EqualFold(cast.ToString(row["runtimeType"]), "php") {
				item.Blockers = []string{a.t.Get("only PHP runtime websites can be migrated: %s", cast.ToString(row["runtimeType"]))}
			}
			// 网站列表只有运行环境名，版本从运行环境列表取
			item.Version = runtimes[cast.ToString(row["runtimeName"])]
			item.Warnings = []string{a.t.Get("if the site connects to a database, change the host in its config from the 1Panel container name to localhost")}
		default:
			item.Subtype = typ
			item.Blockers = []string{a.t.Get("this 1Panel website type is not supported for automatic migration: %s", typ)}
		}
		items = append(items, item)
	}
	return items, nil
}

// phpRuntimes 返回运行环境名到版本的映射
func (a *onePanelAdapter) phpRuntimes(ctx context.Context) map[string]string {
	data, err := a.api(ctx, http.MethodPost, "/runtimes/search", map[string]any{
		"page": 1, "pageSize": 10000, "type": "php",
	})
	if err != nil {
		return nil
	}
	return lo.SliceToMap(a.rows(cast.ToStringMap(data)["items"]), func(row map[string]any) (string, string) {
		return cast.ToString(row["name"]), cast.ToString(cast.ToStringMap(row["params"])["PHP_VERSION"])
	})
}

// databaseServers 列出本机数据库服务
func (a *onePanelAdapter) databaseServers(ctx context.Context) []onePanelDatabaseServer {
	var servers []onePanelDatabaseServer
	for _, subtype := range []string{"mysql", "mariadb", "postgresql"} {
		data, err := a.api(ctx, http.MethodGet, "/databases/db/list/"+subtype, nil)
		if err != nil {
			continue
		}
		for _, server := range a.rows(data) {
			// from 为 remote 的是外部数据库
			name := cast.ToString(server["database"])
			if name == "" || strings.EqualFold(cast.ToString(server["from"]), "remote") {
				continue
			}
			servers = append(servers, onePanelDatabaseServer{subtype: subtype, name: name, version: cast.ToString(server["version"])})
		}
	}
	return servers
}

// databaseItems 列出各数据库服务下的数据库
func (a *onePanelAdapter) databaseItems(ctx context.Context, servers []onePanelDatabaseServer) []types.MigrationItem {
	items := make([]types.MigrationItem, 0)
	for _, server := range servers {
		items = append(items, a.databasesOf(ctx, server.subtype, server.name, server.version)...)
	}
	return items
}

// databasesOf 列出指定数据库服务下的库
func (a *onePanelAdapter) databasesOf(ctx context.Context, subtype, server, version string) []types.MigrationItem {
	path := "/databases/search"
	if subtype == "postgresql" {
		path = "/databases/pg/search"
	}
	// orderBy 用 name，v1 与 v2 都接受
	data, err := a.api(ctx, http.MethodPost, path, map[string]any{
		"page": 1, "pageSize": 10000, "info": "", "database": server, "orderBy": "name", "order": "descending",
	})
	if err != nil {
		return nil
	}

	items := make([]types.MigrationItem, 0)
	for _, row := range a.rows(cast.ToStringMap(data)["items"]) {
		id, name := cast.ToString(row["id"]), cast.ToString(row["name"])
		if id == "" || name == "" {
			continue
		}
		items = append(items, types.MigrationItem{
			Key: biz.MigrationItemKey("database", subtype+":"+id), Type: "database", Subtype: subtype, Name: name,
			Status: "running", TargetName: name, SourceID: id, SourceGroup: server, Version: version,
		})
	}
	return items
}

// databaseUserItems 列出各数据库服务下的用户
func (a *onePanelAdapter) databaseUserItems(
	ctx context.Context,
	servers []onePanelDatabaseServer,
) []types.MigrationItem {
	// v1 没有数据库用户接口
	if a.v1 {
		return nil
	}

	items := make([]types.MigrationItem, 0)
	for _, server := range servers {
		items = append(items, a.usersOf(ctx, server.subtype, server.name)...)
	}
	return items
}

// usersOf 列出指定数据库服务下的用户
func (a *onePanelAdapter) usersOf(ctx context.Context, subtype, server string) []types.MigrationItem {
	data, err := a.api(ctx, http.MethodPost, "/databases/users/search", map[string]any{"database": server})
	if err != nil {
		return nil
	}

	items := make([]types.MigrationItem, 0)
	for _, row := range a.rows(data) {
		username, password := cast.ToString(row["username"]), cast.ToString(row["password"])
		// 密码不可见的用户迁移后无法使用
		if username == "" || password == "" {
			continue
		}
		host := lo.CoalesceOrEmpty(cast.ToString(row["host"]), "%")
		items = append(items, types.MigrationItem{
			Key:  biz.MigrationItemKey("database_user", subtype+":"+server+":"+username+"@"+host),
			Type: "database_user", Subtype: subtype, Name: username + "@" + host, Status: "running",
			TargetName: username, SourceID: username, SourceGroup: server, Version: host,
		})
	}
	return items
}

func (a *onePanelAdapter) Detail(ctx context.Context, item types.MigrationItem) (*types.MigrationDetail, error) {
	detail := &types.MigrationDetail{Item: item}
	var err error
	switch item.Type {
	case "website":
		detail.Website, err = a.websiteDetail(ctx, item)
	case "database":
		detail.Database, err = a.databaseDetail(ctx, item)
	case "database_user":
		detail.DatabaseUser, err = a.databaseUserDetail(ctx, item)
	default:
		err = errors.New(a.t.Get("unsupported migration resource type: %s", item.Type))
	}
	return detail, err
}

func (a *onePanelAdapter) websiteDetail(
	ctx context.Context,
	item types.MigrationItem,
) (*types.MigrationWebsite, error) {
	data, err := a.api(ctx, http.MethodGet, "/websites/"+item.SourceID, nil)
	if err != nil {
		return nil, err
	}
	row := cast.ToStringMap(data)

	// 文件根是 sitePath/index，siteDir 相对于它
	path := strings.TrimRight(cast.ToString(row["sitePath"]), "/") + "/index"
	website := &types.MigrationWebsite{
		Type: item.Subtype, Path: path, Root: path, Remark: cast.ToString(row["remark"]),
		Index: []string{"index.php", "index.html", "index.htm"}, Enabled: item.Status == "running",
		OpenBasedir: cast.ToBool(row["openBaseDir"]), Rewrite: cast.ToString(row["rewrite"]),
	}
	if dir := cast.ToString(row["siteDir"]); dir != "" && dir != "/" {
		website.Root = path + "/" + strings.TrimLeft(dir, "/")
	}
	if expire := cast.ToTime(row["expireDate"]); !expire.IsZero() && expire.Year() > 1970 {
		website.ExpireAt = &expire
	}
	if item.Subtype == "php" {
		website.PHP = a.runtimePHP(ctx, cast.ToString(row["runtimeID"]))
	}
	website.Domains, website.Listens = a.domains(ctx, item.SourceID)
	website.Proxies = a.proxies(ctx, item.SourceID)
	// 根代理在 proxy 字段，与列表重复时以列表为准
	if item.Subtype == "proxy" && !slices.ContainsFunc(website.Proxies, func(proxy types.MigrationProxy) bool {
		return proxy.Location == "/"
	}) {
		if pass := cast.ToString(row["proxy"]); pass != "" {
			website.Proxies = append(website.Proxies, types.MigrationProxy{Location: "/", Pass: a.proxyPass(pass)})
		}
	}
	website.Redirects = a.redirects(ctx, item.SourceID)
	a.applySSL(ctx, item.SourceID, website)
	return website, nil
}

// runtimePHP 读取运行环境的 PHP 版本，优先取 params
func (a *onePanelAdapter) runtimePHP(ctx context.Context, runtimeID string) uint {
	if runtimeID == "" || runtimeID == "0" {
		return 0
	}
	data, err := a.api(ctx, http.MethodGet, "/runtimes/"+runtimeID, nil)
	if err != nil {
		return 0
	}
	row := cast.ToStringMap(data)

	if version := a.phpVersion(cast.ToString(cast.ToStringMap(row["params"])["PHP_VERSION"])); version > 0 {
		return version
	}

	return a.phpVersion(cast.ToString(row["version"]))
}

// domains 读取站点域名与监听端口
func (a *onePanelAdapter) domains(ctx context.Context, websiteID string) ([]string, []string) {
	data, err := a.api(ctx, http.MethodGet, "/websites/domains/"+websiteID, nil)
	if err != nil {
		return nil, nil
	}
	domains, listens := make([]string, 0), make([]string, 0)
	for _, row := range a.rows(data) {
		domain, port := cast.ToString(row["domain"]), cast.ToString(row["port"])
		if domain != "" && !lo.Contains(domains, domain) {
			domains = append(domains, domain)
		}
		if port != "" && port != "0" && !lo.Contains(listens, port) {
			listens = append(listens, port)
		}
	}
	return domains, listens
}

// proxies 读取站点反向代理规则
func (a *onePanelAdapter) proxies(ctx context.Context, websiteID string) []types.MigrationProxy {
	data, err := a.api(ctx, http.MethodPost, "/websites/proxies", map[string]any{"id": cast.ToUint(websiteID)})
	if err != nil {
		return nil
	}
	proxies := make([]types.MigrationProxy, 0)
	for _, row := range a.rows(data) {
		pass := cast.ToString(row["proxyPass"])
		if pass == "" || !cast.ToBool(row["enable"]) {
			continue
		}
		proxies = append(proxies, types.MigrationProxy{
			Location: lo.CoalesceOrEmpty(cast.ToString(row["match"]), "/"), Pass: a.proxyPass(pass),
			Host: cast.ToString(row["proxyHost"]), Replaces: cast.ToStringMapString(row["replaces"]),
		})
	}
	return proxies
}

// proxyPass 为只有 host:port 的代理目标补全协议
func (a *onePanelAdapter) proxyPass(pass string) string {
	if strings.Contains(pass, "://") {
		return pass
	}

	return "http://" + pass
}

// redirects 读取站点重定向规则
func (a *onePanelAdapter) redirects(ctx context.Context, websiteID string) []types.MigrationRedirect {
	data, err := a.api(ctx, http.MethodPost, "/websites/redirect", map[string]any{"websiteId": cast.ToUint(websiteID)})
	if err != nil {
		return nil
	}
	redirects := make([]types.MigrationRedirect, 0)
	for _, row := range a.rows(data) {
		target := cast.ToString(row["redirect"])
		if target == "" || !cast.ToBool(row["enable"]) {
			continue
		}
		redirect := types.MigrationRedirect{
			Type: "url", To: target, KeepURI: cast.ToBool(row["keepPath"]),
			StatusCode: cast.ToInt(row["redirectRoot"]),
		}
		switch cast.ToString(row["type"]) {
		case "domain":
			redirect.Type = "host"
			redirect.From = strings.Join(cast.ToStringSlice(row["domains"]), " ")
		default:
			redirect.From = strings.Join(cast.ToStringSlice(row["paths"]), " ")
		}
		if redirect.StatusCode == 0 {
			redirect.StatusCode = http.StatusMovedPermanently
		}
		redirects = append(redirects, redirect)
	}
	return redirects
}

// applySSL 读取证书与 HTTPS 配置
func (a *onePanelAdapter) applySSL(ctx context.Context, websiteID string, website *types.MigrationWebsite) {
	data, err := a.api(ctx, http.MethodGet, "/websites/"+websiteID+"/https", nil)
	if err != nil {
		return
	}
	config := cast.ToStringMap(data)
	ssl := cast.ToStringMap(config["SSL"])
	website.SSLCert = cast.ToString(ssl["pem"])
	website.SSLKey = cast.ToString(ssl["privateKey"])
	website.HTTPRedirect = cast.ToBool(config["httpConfig"] == "HTTPSOnly")
	website.HSTS = cast.ToBool(config["hsts"])
	website.SSL = cast.ToBool(config["enable"]) && website.SSLCert != "" && website.SSLKey != ""
	if !website.SSL {
		return
	}
	website.SSLProtocols = cast.ToStringSlice(config["SSLProtocol"])
	if !lo.Contains(website.Listens, "443") {
		website.Listens = append(website.Listens, "443")
	}
	website.SSLListens = append(website.SSLListens, "443")
}

func (a *onePanelAdapter) databaseDetail(
	ctx context.Context,
	item types.MigrationItem,
) (*types.MigrationDatabase, error) {
	path := "/databases/search"
	if item.Subtype == "postgresql" {
		path = "/databases/pg/search"
	}
	data, err := a.api(ctx, http.MethodPost, path, map[string]any{
		"page": 1, "pageSize": 10000, "info": item.Name, "database": item.SourceGroup,
		"orderBy": "name", "order": "descending",
	})
	if err != nil {
		return nil, err
	}
	row, ok := lo.Find(a.rows(cast.ToStringMap(data)["items"]), func(row map[string]any) bool {
		return cast.ToString(row["id"]) == item.SourceID
	})
	if !ok {
		return nil, errors.New(a.t.Get("resource no longer exists on the source server"))
	}
	return &types.MigrationDatabase{
		Type: item.Subtype, Version: item.Version, Name: item.Name, Host: "localhost",
		Username: cast.ToString(row["username"]), Password: cast.ToString(row["password"]),
	}, nil
}

// databaseUserDetail 重新读取可能已变更的密码
func (a *onePanelAdapter) databaseUserDetail(
	ctx context.Context,
	item types.MigrationItem,
) (*types.MigrationDatabaseUser, error) {
	data, err := a.api(ctx, http.MethodPost, "/databases/users/search", map[string]any{"database": item.SourceGroup})
	if err != nil {
		return nil, err
	}
	row, ok := lo.Find(a.rows(data), func(row map[string]any) bool {
		return cast.ToString(row["username"]) == item.SourceID && cast.ToString(row["host"]) == item.Version
	})
	if !ok {
		return nil, errors.New(a.t.Get("resource no longer exists on the source server"))
	}

	return &types.MigrationDatabaseUser{
		Type: item.Subtype, Username: item.SourceID,
		Password: cast.ToString(row["password"]), Host: item.Version,
	}, nil
}

func (a *onePanelAdapter) SetRunning(ctx context.Context, item types.MigrationItem, running bool) error {
	if item.Type != "website" {
		return nil
	}
	_, err := a.api(ctx, http.MethodPost, "/websites/operate", map[string]any{
		"id": cast.ToUint(item.SourceID), "operate": lo.Ternary(running, "start", "stop"),
	})
	return err
}

func (a *onePanelAdapter) Backup(ctx context.Context, detail *types.MigrationDetail) (string, error) {
	item := detail.Item
	name := item.Name
	// 先读站点以确定版本，v1 备份记录的 name 是主域名
	if item.Type == "website" {
		data, err := a.api(ctx, http.MethodGet, "/websites/"+item.SourceID, nil)
		if err != nil {
			return "", err
		}
		if a.v1 {
			name = cast.ToString(cast.ToStringMap(data)["primaryDomain"])
		}
	}

	backup := map[string]any{"isImmediate": true}
	switch item.Type {
	case "website":
		backup["type"], backup["name"], backup["detailName"] = "website", name, item.Name
	case "database":
		backup["type"], backup["name"], backup["detailName"] = item.Subtype, item.SourceGroup, item.Name
	default:
		return "", errors.New(a.t.Get("unsupported migration resource type: %s", item.Type))
	}

	// v1 的备份接口是同步的，需延长超时
	if err := a.tryVersions(func() error {
		_, err := a.callTimeout(ctx, http.MethodPost, a.resolve("/backups/backup"), backup, 30*time.Minute)
		return err
	}); err != nil {
		return "", err
	}
	record, err := a.waitBackup(ctx, backup)
	if err != nil {
		return "", err
	}

	// 账号字段 v1 为 source，v2 为 downloadAccountID
	path, err := a.api(ctx, http.MethodPost, "/backups/record/download", map[string]any{
		"source": "LOCAL", "downloadAccountID": 1,
		"fileDir": record["fileDir"], "fileName": record["fileName"],
	})
	if err != nil {
		return "", err
	}
	return cast.ToString(path), nil
}

// waitBackup 轮询最新的备份记录直到备份完成
func (a *onePanelAdapter) waitBackup(ctx context.Context, backup map[string]any) (map[string]any, error) {
	for range 3600 {
		data, err := a.api(ctx, http.MethodPost, "/backups/record/search", map[string]any{
			"page": 1, "pageSize": 1, "type": backup["type"], "name": backup["name"], "detailName": backup["detailName"],
		})
		if err != nil {
			return nil, err
		}
		if records := a.rows(cast.ToStringMap(data)["items"]); len(records) > 0 {
			// v1 的备份记录没有 status，出现即已完成
			switch cast.ToString(records[0]["status"]) {
			case "", "Success":
				return records[0], nil
			case "Failed":
				return nil, errors.New(a.t.Get("the source task failed"))
			}
		}

		select {
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-time.After(time.Second):
		}
	}

	return nil, errors.New(a.t.Get("the source backup did not finish in time"))
}

func (a *onePanelAdapter) Download(ctx context.Context, remote, local string, progress types.MigrationProgress) error {
	return a.tryVersions(func() error {
		a.downloadPath = a.resolve("/files/download")
		return a.download(ctx, remote, local, progress)
	})
}

// api 调用 1Panel 接口，自动识别大版本
func (a *onePanelAdapter) api(ctx context.Context, method, path string, body map[string]any) (any, error) {
	var data any
	err := a.tryVersions(func() error {
		var err error
		data, err = a.call(ctx, method, a.resolve(path), body)
		return err
	})

	return data, err
}

// resolve 按大版本拼接接口路径
func (a *onePanelAdapter) resolve(path string) string {
	if !a.v1 {
		return "/api/v2" + path
	}
	if rest, ok := strings.CutPrefix(path, "/backups"); ok {
		return "/api/v1/settings/backup" + rest
	}

	return "/api/v1" + path
}

// tryVersions 版本未确定时依次尝试 v2、v1
func (a *onePanelAdapter) tryVersions(run func() error) error {
	err := run()
	if err == nil {
		a.known = true
		return nil
	}
	if a.known {
		return err
	}

	a.v1 = true
	retry := run()
	if retry == nil {
		a.known = true
		return nil
	}
	a.v1 = false

	// v1 面板对 v2 请求只返回守卫页，需保留两条错误
	return fmt.Errorf("v2: %w; v1: %w", err, retry)
}

type onePanelDatabaseServer struct {
	subtype, name, version string
}

// newOnePanelClient 签名为 md5("1panel" + 密钥 + 时间戳)
func newOnePanelClient(conn *request.ToolboxMigrationConnection, client *resty.Client) *migrationClient {
	return &migrationClient{
		client: client,
		url:    conn.URL,
		sign: func(req *resty.Request) {
			timestamp := strconv.FormatInt(time.Now().Unix(), 10)
			token := md5.Sum([]byte("1panel" + conn.APIKey + timestamp)) //nolint:gosec
			req.SetHeader("1Panel-Timestamp", timestamp).SetHeader("1Panel-Token", hex.EncodeToString(token[:]))
		},
		unwrap: func(body []byte) (any, error) {
			var result struct {
				Code    int    `json:"code"`
				Message string `json:"message"`
				Data    any    `json:"data"`
			}
			if err := json.Unmarshal(body, &result); err != nil {
				return nil, fmt.Errorf("invalid response: %w", err)
			}
			if result.Code != http.StatusOK {
				return nil, errors.New(result.Message)
			}
			return result.Data, nil
		},
		downloadParam: "path",
	}
}
