package biz

import (
	"context"
	"errors"
	"log/slog"

	"github.com/leonelquinteros/gotext"
	"github.com/spf13/cast"
)

// FirewallFilterRepo 面板维护的内核过滤表
type FirewallFilterRepo interface {
	// Available 系统是否支持下发过滤表
	Available() bool
	// Sync 使过滤表与面板配置保持一致
	Sync(ctx context.Context) error
}

type FirewallFilterUsecase struct {
	t       *gotext.Locale
	log     *slog.Logger
	repo    FirewallFilterRepo
	setting SettingRepo
}

func NewFirewallFilterUsecase(
	t *gotext.Locale,
	log *slog.Logger,
	repo FirewallFilterRepo,
	setting SettingRepo,
) *FirewallFilterUsecase {
	return &FirewallFilterUsecase{t: t, log: log, repo: repo, setting: setting}
}

// Sync 把过滤表下发到内核
func (uc *FirewallFilterUsecase) Sync(ctx context.Context) error {
	return uc.repo.Sync(ctx)
}

// ContainerPorts 容器映射端口是否受防火墙管控
func (uc *FirewallFilterUsecase) ContainerPorts() (bool, error) {
	return uc.setting.GetBool(SettingKeyFirewallContainerPorts)
}

// UpdateContainerPorts 下发失败时回滚设置
func (uc *FirewallFilterUsecase) UpdateContainerPorts(ctx context.Context, enabled bool) error {
	old, err := uc.ContainerPorts()
	if err != nil {
		return err
	}
	if err = uc.setting.Set(SettingKeyFirewallContainerPorts, cast.ToString(enabled)); err != nil {
		return err
	}
	if err = uc.repo.Sync(ctx); err != nil {
		_ = uc.setting.Set(SettingKeyFirewallContainerPorts, cast.ToString(old))
		return errors.New(uc.t.Get("failed to apply firewall filter rules: %v", err))
	}

	uc.log.Info(uc.t.Get("firewall container port filtering updated"), slog.String("type", OperationTypeFirewall), slog.Uint64("operator_id", OperatorID(ctx)), slog.Bool("status", enabled))

	return nil
}
