package apploader

import (
	"context"
	"reflect"
	"slices"
	"strings"
	"sync"

	"github.com/go-chi/chi/v5"

	"github.com/acepanel/panel/v3/pkg/types"
)

var apps sync.Map

type Loader struct{}

func (r *Loader) Add(app ...types.App) {
	for item := range slices.Values(app) {
		slug := getSlug(item)
		apps.Store(slug, item)
	}
}

func (r *Loader) Register(mux chi.Router) {
	apps.Range(func(key, value any) bool {
		slug, ok1 := key.(string)
		app, ok2 := value.(types.App)
		if ok1 && ok2 {
			mux.Route("/"+slug, app.Route)
		}
		return true
	})
}

func (r *Loader) Get(slug string) (types.App, bool) {
	v, ok := apps.Load(slug)
	if !ok {
		return nil, false
	}
	app, ok := v.(types.App)
	return app, ok
}

// certSyncer 由带网页入口的应用实现，让入口的证书跟上设置
type certSyncer interface {
	SyncCert(ctx context.Context)
}

// SyncCerts 让已加载的应用各自对齐入口证书，面板启动、面板证书变化和后台任务结束时调用
func SyncCerts(ctx context.Context) {
	apps.Range(func(_, value any) bool {
		if syncer, ok := value.(certSyncer); ok {
			syncer.SyncCert(ctx)
		}
		return true
	})
}

// SupportedSlugs 返回当前版本内置的应用标识，无需构造应用实例。
func SupportedSlugs() []string {
	return []string{
		"apache",
		"caddy",
		"clickhouse",
		"codeserver",
		"docker",
		"elasticsearch",
		"fail2ban",
		"frp",
		"gitea",
		"grafana",
		"kafka",
		"mariadb",
		"memcached",
		"minio",
		"mongodb",
		"mysql",
		"nginx",
		"openlitespeed",
		"openresty",
		"opensearch",
		"percona",
		"pgadmin",
		"phpmyadmin",
		"podman",
		"postgresql",
		"prometheus",
		"pureftpd",
		"redis",
		"rocketmq",
		"rsync",
		"s3fs",
		"stalwart",
		"supervisor",
		"valkey",
	}
}

func getSlug(app types.App) string {
	if app == nil {
		return ""
	}

	t := reflect.TypeOf(app)
	if t.Kind() == reflect.Pointer {
		t = t.Elem()
	}

	pkgPath := t.PkgPath()
	if pkgPath == "" {
		return ""
	}

	parts := strings.Split(pkgPath, "/")
	return parts[len(parts)-1]
}
