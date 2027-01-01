package biz

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/cert"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/firewall"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/os"
	"github.com/acepanel/panel/v3/pkg/tlscert"
	"github.com/acepanel/panel/v3/pkg/tools"
)

type SettingKey string

const (
	SettingKeyName                      SettingKey = "name"
	SettingKeyVersion                   SettingKey = "version"
	SettingKeyChannel                   SettingKey = "channel"
	SettingKeyMonitor                   SettingKey = "monitor"
	SettingKeyMonitorDays               SettingKey = "monitor_days"
	SettingKeyMonitorInterval           SettingKey = "monitor_interval"
	SettingKeyBackupPath                SettingKey = "backup_path"
	SettingKeyBackupFormat              SettingKey = "backup_format"    // tar.xz、tar.gz、tar.zst、zip、7z
	SettingKeyBackupCPULimit            SettingKey = "backup_cpu_limit" // 占整机 CPU 的百分比
	SettingKeyWebsitePath               SettingKey = "website_path"
	SettingKeyProjectPath               SettingKey = "project_path"
	SettingKeyContainerSock             SettingKey = "container_sock"
	SettingKeyWebsiteTLSVersions        SettingKey = "website_tls_versions"
	SettingKeyWebsiteListenIPv6         SettingKey = "website_listen_ipv6"
	SettingKeyMySQLRootPassword         SettingKey = "mysql_root_password"
	SettingKeyPostgresPassword          SettingKey = "postgres_password"
	SettingKeyMongoDBAdminPassword      SettingKey = "mongodb_admin_password"
	SettingKeyClickHouseDefaultPassword SettingKey = "clickhouse_default_password"
	SettingKeyStalwartAdminUser         SettingKey = "stalwart_admin_user"
	SettingKeyStalwartAdminPassword     SettingKey = "stalwart_admin_password"
	SettingKeyStalwartCertID            SettingKey = "stalwart_cert_id"       // 面板证书 ID
	SettingKeyStalwartCertObject        SettingKey = "stalwart_cert_object"   // Stalwart 中的证书对象 ID
	SettingKeyStalwartProxyWebsite      SettingKey = "stalwart_proxy_website" // 反代网站 ID
	SettingKeyOfflineMode               SettingKey = "offline_mode"
	SettingKeyAutoUpdate                SettingKey = "auto_update"
	SettingKeyWebserver                 SettingKey = "webserver"
	SettingKeyPublicIPs                 SettingKey = "public_ips"
	SettingHiddenMenu                   SettingKey = "hidden_menu"
	SettingKeyCustomLogo                SettingKey = "custom_logo"
	SettingKeyMemo                      SettingKey = "memo"
	SettingKeyFirewallContainerPorts    SettingKey = "firewall_container_ports" // 容器映射端口是否受防火墙规则管控
	SettingKeyScanAware                 SettingKey = "scan_aware"
	SettingKeyScanAwareDays             SettingKey = "scan_aware_days"
	SettingKeyScanAwareInterfaces       SettingKey = "scan_aware_interfaces"
	SettingKeyScanAwareAutoBlock        SettingKey = "scan_aware_auto_block"
	SettingKeyScanAwareBlockThreshold   SettingKey = "scan_aware_block_threshold"
	SettingKeyScanAwareBlockWindow      SettingKey = "scan_aware_block_window"
	SettingKeyScanAwareBlockOutbound    SettingKey = "scan_aware_block_outbound"
	SettingKeyScanAwareBlockDuration    SettingKey = "scan_aware_block_duration" // 小时，0 为永久
	SettingKeyScanAwareWhitelist        SettingKey = "scan_aware_whitelist"      // JSON 数组
	SettingKeyWebsiteStatDays           SettingKey = "website_stat_days"
	SettingKeyWebsiteStatErrBufMax      SettingKey = "website_stat_err_buf_max"
	SettingKeyWebsiteStatUVMaxKeys      SettingKey = "website_stat_uv_max_keys"
	SettingKeyWebsiteStatIPMaxKeys      SettingKey = "website_stat_ip_max_keys"
	SettingKeyWebsiteStatDetailMaxKeys  SettingKey = "website_stat_detail_max_keys"
	SettingKeyWebsiteStatBodyEnabled    SettingKey = "website_stat_body_enabled"
	SettingKeyIPDBType                  SettingKey = "ipdb_type" // 空、custom、subscribe
	SettingKeyIPDBURL                   SettingKey = "ipdb_url"  // 订阅链接
	SettingKeyIPDBPath                  SettingKey = "ipdb_path"
	SettingKeyInfoRan                   SettingKey = "info_ran"            // info 命令是否已运行过
	SettingKeyServiceLogCleared         SettingKey = "service_log_cleared" // 后接 :服务名，值为清空时刻（Unix 微秒）
	SettingKeyTamperEnabled             SettingKey = "tamper_enabled"
	SettingKeyTamperMode                SettingKey = "tamper_mode"      // chattr、ebpf
	SettingKeyTamperBlockNew            SettingKey = "tamper_block_new" // 新建受保护类型文件时删除拦截
	SettingKeyTamperLogDays             SettingKey = "tamper_log_days"
	SettingKeyNotifyEvents              SettingKey = "notify_event_types"    // JSON 数组
	SettingKeyNotifyEventChannels       SettingKey = "notify_event_channels" // 渠道 ID 的 JSON 数组
	SettingKeyAlertLogDays              SettingKey = "alert_log_days"
	SettingKeyDailySummaryDate          SettingKey = "daily_summary_date" // 已汇总到的日期
)

// DefaultBackupCPULimit 未设置时的备份 CPU 限制
const DefaultBackupCPULimit = 80

type Setting struct {
	ID        uint       `gorm:"primaryKey" json:"id"`
	Key       SettingKey `gorm:"not null;default:'';unique" json:"key"`
	Value     string     `gorm:"not null;default:''" json:"value"`
	CreatedAt time.Time  `json:"created_at"`
	UpdatedAt time.Time  `json:"updated_at"`
}

type SettingRepo interface {
	Get(key SettingKey, defaultValue ...string) (string, error)
	GetBool(key SettingKey, defaultValue ...bool) (bool, error)
	GetInt(key SettingKey, defaultValue ...int) (int, error)
	GetSlice(key SettingKey, defaultValue ...[]string) ([]string, error)
	Set(key SettingKey, value string) error
	SetSlice(key SettingKey, value []string) error
	Delete(key SettingKey) error
	GetPanel() (*request.SettingPanel, error)
}

type SettingUsecase struct {
	repo SettingRepo
	task TaskRepo
	t    *gotext.Locale
	log  *slog.Logger
}

func NewSettingUsecase(t *gotext.Locale, log *slog.Logger, settingRepo SettingRepo, taskRepo TaskRepo) *SettingUsecase {
	return &SettingUsecase{
		repo: settingRepo,
		task: taskRepo,
		t:    t,
		log:  log,
	}
}

func (uc *SettingUsecase) Get(key SettingKey, defaultValue ...string) (string, error) {
	return uc.repo.Get(key, defaultValue...)
}

func (uc *SettingUsecase) GetBool(key SettingKey, defaultValue ...bool) (bool, error) {
	return uc.repo.GetBool(key, defaultValue...)
}

func (uc *SettingUsecase) GetInt(key SettingKey, defaultValue ...int) (int, error) {
	return uc.repo.GetInt(key, defaultValue...)
}

func (uc *SettingUsecase) GetSlice(key SettingKey, defaultValue ...[]string) ([]string, error) {
	return uc.repo.GetSlice(key, defaultValue...)
}

func (uc *SettingUsecase) Set(key SettingKey, value string) error {
	return uc.repo.Set(key, value)
}

func (uc *SettingUsecase) SetSlice(key SettingKey, value []string) error {
	return uc.repo.SetSlice(key, value)
}

func (uc *SettingUsecase) Delete(key SettingKey) error {
	return uc.repo.Delete(key)
}

func (uc *SettingUsecase) GetPanel() (*request.SettingPanel, error) {
	return uc.repo.GetPanel()
}

func (uc *SettingUsecase) UpdatePanel(ctx context.Context, req *request.SettingPanel) (bool, error) {
	conf, err := config.Load()
	if err != nil {
		return false, err
	}
	certChanged, err := uc.preparePanelCert(req, conf.HTTP.TLS)
	if err != nil {
		return false, err
	}
	portChanged := req.Port != conf.HTTP.Port
	if portChanged && os.TCPPortInUse(req.Port) { //nolint:contextcheck
		return false, errors.New(uc.t.Get("port is already in use"))
	}

	conf.App.Locale = req.Locale
	conf.HTTP.Port = req.Port
	conf.HTTP.Entrance = "/" + strings.Trim(req.Entrance, "/")
	conf.HTTP.EntranceError = req.EntranceError
	conf.HTTP.LoginCaptcha = req.LoginCaptcha
	conf.HTTP.TLS = req.TLS
	conf.HTTP.IPHeader = req.IPHeader
	conf.HTTP.TrustedProxies = req.TrustedProxies
	conf.HTTP.BindDomain = req.BindDomain
	conf.HTTP.BindIP = req.BindIP
	conf.HTTP.BindUA = req.BindUA
	conf.Session.Lifetime = req.Lifetime
	same, err := config.Check(conf)
	if err != nil {
		return false, err
	}
	restartFlag := certChanged || !same

	if restartFlag && uc.task.HasRunningTask() {
		return false, errors.New(uc.t.Get("background task is running, modifying some settings is prohibited, please try again later"))
	}

	if portChanged {
		// 放行端口后须完成保存，不随请求取消而中断
		ctx = context.WithoutCancel(ctx)
		if _, err = firewall.OpenPort(ctx, req.Port, firewall.ProtocolTCPUDP); err != nil {
			return false, err
		}
	}

	ipdbURL := req.IPDBURL
	if req.IPDBType == "subscribe" && ipdbURL == "" {
		// https://github.com/metowolf/qqwry.ipdb
		ipdbURL = "https://fastly.jsdelivr.net/npm/qqwry.ipdb/qqwry.ipdb"
	}
	for _, item := range []struct {
		key   SettingKey
		value string
	}{
		{SettingKeyName, req.Name},
		{SettingKeyChannel, req.Channel},
		{SettingKeyOfflineMode, cast.ToString(req.OfflineMode)},
		{SettingKeyAutoUpdate, cast.ToString(req.AutoUpdate)},
		{SettingKeyWebsitePath, req.WebsitePath},
		{SettingKeyBackupPath, req.BackupPath},
		{SettingKeyBackupFormat, req.BackupFormat},
		{SettingKeyBackupCPULimit, cast.ToString(req.BackupCPULimit)},
		{SettingKeyProjectPath, req.ProjectPath},
		{SettingKeyContainerSock, req.ContainerSock},
		{SettingKeyCustomLogo, req.CustomLogo},
		{SettingKeyIPDBType, req.IPDBType},
		{SettingKeyIPDBURL, ipdbURL},
		{SettingKeyIPDBPath, req.IPDBPath},
	} {
		if err = uc.repo.Set(item.key, item.value); err != nil {
			return false, err
		}
	}
	if err = uc.repo.SetSlice(SettingHiddenMenu, req.HiddenMenu); err != nil {
		return false, err
	}
	if err = uc.repo.SetSlice(SettingKeyPublicIPs, req.PublicIP); err != nil {
		return false, err
	}

	if req.IPDBType == "subscribe" && ipdbURL != "" {
		go func() {
			ctx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Minute)
			defer cancel()
			destPath := filepath.Join(app.Root, "panel/storage/geo.ipdb")
			if err := tools.DownloadFile(ctx, ipdbURL, destPath); err != nil {
				uc.log.Warn(uc.t.Get("failed to download ipdb"), slog.String("url", ipdbURL), slog.Any("err", err))
			} else {
				uc.log.Info(uc.t.Get("ipdb downloaded"), slog.String("url", ipdbURL))
			}
		}()
	}

	if certChanged {
		if err = uc.writePanelCert(req.Cert, req.Key); err != nil {
			return false, err
		}
	}
	if err = config.Save(conf); err != nil {
		return false, err
	}

	uc.log.Info(uc.t.Get("panel settings updated"), slog.String("type", OperationTypeSetting), slog.Uint64("operator_id", OperatorID(ctx)), slog.String("name", req.Name), slog.Uint64("port", uint64(req.Port)), slog.String("locale", req.Locale), slog.String("tls", req.TLS), slog.Uint64("lifetime", uint64(req.Lifetime)), slog.Any("bind_domain", req.BindDomain), slog.Bool("restart", restartFlag))

	return restartFlag, nil
}

func (uc *SettingUsecase) UpdateCert(req *request.SettingCert) error {
	if uc.task.HasRunningTask() {
		return errors.New(uc.t.Get("background task is running, modifying some settings is prohibited, please try again later"))
	}
	return uc.writePanelCert(req.Cert, req.Key)
}

func (uc *SettingUsecase) preparePanelCert(req *request.SettingPanel, currentTLS string) (bool, error) {
	if req.TLS == "self-signed" && currentTLS != req.TLS {
		crt, key, err := cert.GenerateSelfSigned(tools.LocalCertNames(req.BindDomain))
		if err != nil {
			return false, errors.New(uc.t.Get("failed to generate self-signed certificate: %v", err))
		}
		req.Cert, req.Key = string(crt), string(key)
		return true, nil
	}
	// 自动管理的证书可能已续签，不用表单里的旧值覆盖
	if req.TLS != "custom" {
		return false, nil
	}
	if _, err := tlscert.ParsePair([]byte(req.Cert), []byte(req.Key)); err != nil {
		return false, errors.New(uc.t.Get("failed to parse certificate: %v", err))
	}
	oldCert, _ := io.Read(filepath.Join(app.Root, "panel/storage/cert.pem"))
	oldKey, _ := io.Read(filepath.Join(app.Root, "panel/storage/cert.key"))
	return oldCert != req.Cert || oldKey != req.Key, nil
}

func (uc *SettingUsecase) writePanelCert(crt, key string) error {
	certFile := filepath.Join(app.Root, "panel/storage/cert.pem")
	keyFile := filepath.Join(app.Root, "panel/storage/cert.key")
	if err := tlscert.WritePair(certFile, keyFile, []byte(crt), []byte(key)); err != nil {
		return errors.New(uc.t.Get("failed to update panel certificate: %v", err))
	}
	return nil
}
