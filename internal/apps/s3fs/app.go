package s3fs

import (
	"context"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"regexp"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/service"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/types"
)

type App struct {
	t   *gotext.Locale
	log *slog.Logger
}

func NewApp(t *gotext.Locale, log *slog.Logger) *App {
	return &App{
		t:   t,
		log: log,
	}
}

func (s *App) Route(r chi.Router) {
	r.Get("/mounts", s.List)
	r.Post("/mounts", s.Create)
	r.Delete("/mounts", s.Delete)
}

func (s *App) Status(ctx context.Context) string {
	return types.AppStatusNA
}

func (s *App) List(w http.ResponseWriter, r *http.Request) {
	list, err := s.mounts(r.Context())
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to get s3fs list: %v", err))
		return
	}

	paged, total := service.Paginate(r, list)

	s.log.Info(s.t.Get("s3fs mount list viewed"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "s3fs"), slog.Uint64("page", cast.ToUint64(r.URL.Query().Get("page"))))
	service.Success(w, chix.M{
		"total": total,
		"items": paged,
	})
}

func (s *App) Create(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[Create](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	// 只比较主机名前缀与路径，不做子串匹配
	if endpoint, _ := url.Parse(req.URL); endpoint != nil &&
		(strings.HasPrefix(endpoint.Hostname(), req.Bucket+".") || strings.Trim(endpoint.Path, "/") == req.Bucket) {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("endpoint should not contain bucket"))
		return
	}

	if !io.Exists(req.Path) {
		if err = os.MkdirAll(req.Path, 0755); err != nil {
			service.Error(w, http.StatusUnprocessableEntity, s.t.Get("failed to create mount path: %v", err))
			return
		}
	}
	if !io.Empty(req.Path) {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("mount path is not empty"))
		return
	}

	list, err := s.mounts(r.Context())
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to get s3fs list: %v", err))
		return
	}

	if lo.ContainsBy(list, func(item Mount) bool { return item.Path == req.Path }) {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("mount path already exists"))
		return
	}

	id := time.Now().UnixMicro()
	password := req.Ak + ":" + req.Sk
	if err = io.Write("/etc/passwd-s3fs-"+cast.ToString(id), password, 0600); err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to create passwd file: %v", err))
		return
	}
	// 挂载与回滚须完整执行，不跟随请求取消
	ctx := context.WithoutCancel(r.Context())
	if _, err = shell.Execf(ctx, `echo 's3fs#%s %s fuse3 _netdev,allow_other,url=%s,passwd_file=/etc/passwd-s3fs-%s 0 0' >> /etc/fstab`, req.Bucket, req.Path, req.URL, cast.ToString(id)); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if _, err = shell.Execf(ctx, "mount -a"); err != nil {
		_, _ = shell.Execf(ctx, `sed -E -i 's@^s3fs#%s\s%s.*$@@g' /etc/fstab`, regexp.QuoteMeta(req.Bucket), regexp.QuoteMeta(req.Path))
		_ = os.Remove("/etc/passwd-s3fs-" + cast.ToString(id))
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if _, err = shell.Execf(ctx, "mountpoint -q %s", shell.Quote(req.Path)); err != nil {
		_, _ = shell.Execf(ctx, `sed -E -i 's@^s3fs#%s\s%s.*$@@g' /etc/fstab`, regexp.QuoteMeta(req.Bucket), regexp.QuoteMeta(req.Path))
		_ = os.Remove("/etc/passwd-s3fs-" + cast.ToString(id))
		service.Error(w, http.StatusInternalServerError, s.t.Get("mount failed: %v", err))
		return
	}

	s.log.Info(s.t.Get("s3fs mount created"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "s3fs"), slog.Int64("id", id), slog.String("bucket", req.Bucket), slog.String("path", req.Path), slog.String("url", req.URL))
	service.Success(w, nil)
}

func (s *App) Delete(w http.ResponseWriter, r *http.Request) {
	req, err := service.Bind[Delete](r)
	if err != nil {
		service.Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	list, err := s.mounts(r.Context())
	if err != nil {
		service.Error(w, http.StatusInternalServerError, s.t.Get("failed to get s3fs list: %v", err))
		return
	}

	mount, ok := lo.Find(list, func(item Mount) bool { return item.ID == req.ID })
	if !ok {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("mount not found"))
		return
	}

	// 卸载与清理须完整执行，不跟随请求取消
	ctx := context.WithoutCancel(r.Context())
	_, _ = shell.Execf(ctx, `fusermount3 -uz '%s'`, mount.Path)
	_, err2 := shell.Execf(ctx, `umount -lf '%s'`, mount.Path)
	if _, err = shell.Execf(ctx, "mountpoint -q %s", shell.Quote(mount.Path)); err == nil {
		service.Error(w, http.StatusUnprocessableEntity, s.t.Get("failed to unmount: %v", err2))
		return
	}

	if _, err = shell.Execf(ctx, `sed -E -i 's@^s3fs#%s\s%s.*$@@g' /etc/fstab`, regexp.QuoteMeta(mount.Bucket), regexp.QuoteMeta(mount.Path)); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if _, err = shell.Execf(ctx, "mount -a"); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if err = io.Remove("/etc/passwd-s3fs-" + cast.ToString(mount.ID)); err != nil {
		service.Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Warn(s.t.Get("s3fs mount deleted"), slog.String("type", biz.OperationTypeApp), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("app", "s3fs"), slog.Int64("id", mount.ID), slog.String("bucket", mount.Bucket), slog.String("path", mount.Path), slog.String("url", mount.URL))
	service.Success(w, nil)
}

func (s *App) mounts(ctx context.Context) ([]Mount, error) {
	re := regexp.MustCompile(`^s3fs#(.*?)\s+(.*?)\s+fuse.*?url=(.*?),passwd_file=/etc/passwd-s3fs-(.*?)\s+`)
	fstab, err := os.ReadFile("/etc/fstab")
	if err != nil {
		return nil, err
	}
	lines := strings.Split(string(fstab), "\n")

	var mounts []Mount

	ids, err := shell.Execf(ctx, "find /etc -maxdepth 1 -name 'passwd-s3fs-*'")
	if err != nil {
		return nil, err
	}
	for id := range strings.SplitSeq(ids, "\n") {
		id = strings.TrimPrefix(id, "/etc/passwd-s3fs-")
		id = strings.TrimSpace(id)
		if id == "" {
			continue
		}
		mount := Mount{
			ID: cast.ToInt64(id),
		}
		for _, line := range lines {
			if line == "" {
				continue
			}
			if strings.Contains(line, id) {
				matches := re.FindStringSubmatch(line)
				if len(matches) == 5 {
					mount.Bucket = matches[1]
					mount.Path = matches[2]
					mount.URL = matches[3]
					break
				}
			}
		}

		if mount.ID == 0 || mount.Path == "" || mount.Bucket == "" || mount.URL == "" {
			continue
		}

		mounts = append(mounts, mount)
	}

	return mounts, nil
}
