package service

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/ntp"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/tools"
	"github.com/acepanel/panel/v3/pkg/types"
)

type ToolboxSystemService struct {
	t   *gotext.Locale
	log *slog.Logger
}

func NewToolboxSystemService(t *gotext.Locale, log *slog.Logger) *ToolboxSystemService {
	return &ToolboxSystemService{
		t:   t,
		log: log,
	}
}

func (s *ToolboxSystemService) GetSWAP(w http.ResponseWriter, r *http.Request) {
	// size 为面板 swap 文件大小，单位 MB
	total, used, free := "0.00 B", "0.00 B", "0.00 B"
	size := int64(0)
	if io.Exists(filepath.Join(app.Root, "swap")) {
		file, err := os.Stat(filepath.Join(app.Root, "swap"))
		if err == nil {
			size = file.Size() / 1024 / 1024
		}
	}

	raw, err := shell.Execf(r.Context(), "free | grep Swap")
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get SWAP: %v", err))
		return
	}

	match := regexp.MustCompile(`Swap:\s+(\d+)\s+(\d+)\s+(\d+)`).FindStringSubmatch(raw)
	if len(match) >= 4 {
		total = tools.FormatBytes(cast.ToFloat64(match[1]) * 1024)
		used = tools.FormatBytes(cast.ToFloat64(match[2]) * 1024)
		free = tools.FormatBytes(cast.ToFloat64(match[3]) * 1024)
	}

	s.log.Info(s.t.Get("swap viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", filepath.Join(app.Root, "swap")))
	Success(w, chix.M{
		"total": total,
		"size":  size,
		"used":  used,
		"free":  free,
	})
}

func (s *ToolboxSystemService) UpdateSWAP(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSystemSWAP](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	// swapoff 到 swapon 须整体完成，不随请求取消
	ctx := context.WithoutCancel(r.Context())

	if err = s.removeSWAP(ctx); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if req.Size > 0 {
		if err = s.createSWAP(ctx, req.Size); err != nil {
			// 留下未启用的文件会让界面误显示已有 SWAP
			_ = s.removeSWAP(ctx)
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	}

	s.log.Info(s.t.Get("swap updated"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Int64("size", req.Size), slog.String("path", filepath.Join(app.Root, "swap")))
	Success(w, nil)
}

// removeSWAP 停用并删除面板的 SWAP 文件
func (s *ToolboxSystemService) removeSWAP(ctx context.Context) error {
	path := filepath.Join(app.Root, "swap")
	if !io.Exists(path) {
		return nil
	}

	// 未启用的文件执行 swapoff 会报错
	active, err := shell.Execf(ctx, "swapon --show=NAME --noheadings")
	if err != nil {
		return err
	}
	if slices.Contains(strings.Fields(active), path) {
		if _, err = shell.Execf(ctx, "swapoff '%s'", path); err != nil {
			return err
		}
	}
	if err = io.Remove(path); err != nil {
		return err
	}
	_, err = shell.Execf(ctx, `sed -i "\|^%s|d" /etc/fstab`, path)
	return err
}

// createSWAP 创建并启用 SWAP 文件，size 单位为 MB
func (s *ToolboxSystemService) createSWAP(ctx context.Context, size int64) error {
	path := filepath.Join(app.Root, "swap")
	free, err := shell.Execf(ctx, "df -k %s | awk '{print $4}' | tail -n 1", app.Root)
	if err != nil {
		return errors.New(s.t.Get("failed to get disk space: %v", err))
	}
	if cast.ToInt64(free)*1024 < size*1024*1024 {
		return errors.New(s.t.Get("disk space is insufficient, current free %s", tools.FormatBytes(cast.ToFloat64(free)*1024)))
	}

	btrfsCheck, _ := shell.Execf(ctx, "df -T %s | awk '{print $2}' | tail -n 1", app.Root)
	if strings.Contains(btrfsCheck, "btrfs") {
		if _, err = shell.Execf(ctx, "btrfs filesystem mkswapfile --size %dM --uuid clear %s", size, path); err != nil {
			return err
		}
	} else {
		if _, err = shell.Execf(ctx, "dd if=/dev/zero of=%s bs=1M count=%d", path, size); err != nil {
			return err
		}
		if _, err = shell.Execf(ctx, "mkswap -f '%s'", path); err != nil {
			return err
		}
		if err = io.Chmod(path, 0600); err != nil {
			return errors.New(s.t.Get("failed to set SWAP permission: %v", err))
		}
	}
	if _, err = shell.Execf(ctx, "swapon '%s'", path); err != nil {
		return err
	}

	//nolint:dupword
	_, err = shell.Execf(ctx, "echo '%s    swap    swap    defaults    0 0' >> /etc/fstab", path)
	return err
}

func (s *ToolboxSystemService) GetTimezone(w http.ResponseWriter, r *http.Request) {
	raw, err := shell.Execf(r.Context(), "timedatectl | grep zone")
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get timezone: %v", err))
		return
	}

	timezone := ""
	if match := regexp.MustCompile(`zone:\s+(\S+)`).FindStringSubmatch(raw); match != nil {
		timezone = match[1]
	}

	zonesRaw, err := shell.Execf(r.Context(), "timedatectl list-timezones")
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get available timezones: %v", err))
		return
	}
	zonesList := lo.Map(strings.Split(zonesRaw, "\n"), func(z string, _ int) types.LV {
		return types.LV{Label: z, Value: z}
	})

	s.log.Info(s.t.Get("timezone viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())))
	Success(w, chix.M{
		"timezone":  timezone,
		"timezones": zonesList,
	})
}

func (s *ToolboxSystemService) UpdateTimezone(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSystemTimezone](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if _, err = shell.Execf(r.Context(), "timedatectl set-timezone '%s'", req.Timezone); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("timezone updated"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("timezone", req.Timezone))
	Success(w, nil)
}

func (s *ToolboxSystemService) UpdateTime(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSystemTime](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = ntp.UpdateSystemTime(r.Context(), req.Time); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("system time updated"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("system_time", req.Time.Format(time.DateTime)))
	Success(w, nil)
}

func (s *ToolboxSystemService) SyncTime(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSystemSyncTime](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	var now time.Time
	if req.Server != "" {
		now, err = ntp.Now(req.Server)
	} else {
		now, err = ntp.Now()
	}
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if err = ntp.UpdateSystemTime(r.Context(), now); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("system time synced"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("server", req.Server), slog.String("system_time", now.Format(time.DateTime)))
	Success(w, nil)
}

func (s *ToolboxSystemService) GetNTPServers(w http.ResponseWriter, r *http.Request) {
	config, err := ntp.GetSystemNTPConfig(r.Context())
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get NTP configuration: %v", err))
		return
	}

	s.log.Info(s.t.Get("ntp servers viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())))
	Success(w, chix.M{
		"service_type": config.ServiceType,
		"servers":      config.Servers,
		"builtins":     ntp.GetBuiltinServers(),
	})
}

func (s *ToolboxSystemService) UpdateNTPServers(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSystemNTPServers](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = ntp.SetSystemNTPServers(r.Context(), req.Servers); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to set NTP servers: %v", err))
		return
	}

	s.log.Info(s.t.Get("ntp servers updated"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Any("servers", req.Servers))
	Success(w, nil)
}

func (s *ToolboxSystemService) GetHostname(w http.ResponseWriter, r *http.Request) {
	hostname, err := shell.Execf(r.Context(), "hostnamectl hostname")
	if err != nil {
		hostname, _ = io.Read("/etc/hostname")
	}
	s.log.Info(s.t.Get("hostname viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())))
	Success(w, strings.TrimSpace(hostname))
}

func (s *ToolboxSystemService) UpdateHostname(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSystemHostname](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if _, err = shell.Execf(r.Context(), "hostnamectl hostname '%s'", req.Hostname); err != nil {
		if err = io.Write("/etc/hostname", req.Hostname, 0644); err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("failed to set hostname: %v", err))
			return
		}
	}

	s.log.Info(s.t.Get("hostname updated"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("hostname", req.Hostname))
	Success(w, nil)
}

func (s *ToolboxSystemService) GetHosts(w http.ResponseWriter, r *http.Request) {
	hosts, _ := io.Read("/etc/hosts")
	s.log.Info(s.t.Get("hosts file viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", "/etc/hosts"))
	Success(w, hosts)
}

func (s *ToolboxSystemService) UpdateHosts(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxSystemHosts](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = io.Write("/etc/hosts", req.Hosts, 0644); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to set hosts: %v", err))
		return
	}

	s.log.Info(s.t.Get("hosts file saved"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", "/etc/hosts"))
	Success(w, nil)
}
