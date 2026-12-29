package app

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os/signal"
	"syscall"
	"time"

	"github.com/bddjr/hlfhr"
	"github.com/go-gormigrate/gormigrate/v2"
	"github.com/libtnb/cron"

	"github.com/acepanel/panel/v3/pkg/apploader"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/types"
)

type Ace struct {
	conf     *config.Config
	server   *hlfhr.Server
	migrator *gormigrate.Gormigrate
	cron     *cron.Cron
	runner   types.TaskRunner
}

func NewAce(
	conf *config.Config,
	cron *cron.Cron,
	migrator *gormigrate.Gormigrate,
	server *hlfhr.Server,
	runner types.TaskRunner,
) *Ace {
	return &Ace{
		conf:     conf,
		server:   server,
		migrator: migrator,
		cron:     cron,
		runner:   runner,
	}
}

func (r *Ace) Run() error {
	if err := r.migrator.Migrate(); err != nil {
		return err
	}
	fmt.Println("[DB] database migrated")

	if err := r.cron.Start(); err != nil {
		return err
	}
	fmt.Println("[CRON] cron scheduler started")

	sigCtx, stopSignal := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stopSignal()

	runnerCtx, runnerCancel := context.WithCancel(sigCtx)
	defer runnerCancel()

	r.runner.Run(runnerCtx)

	// 升级前已安装的应用依赖启动时同步证书
	go apploader.SyncCerts(runnerCtx)

	serverErr := make(chan error, 1)
	go func() {
		fmt.Println("[HTTPS] listening and serving on port", r.conf.HTTP.Port)
		if err := r.server.ListenAndServeTLS("", ""); !errors.Is(err, http.ErrServerClosed) {
			serverErr <- err
		}
		close(serverErr)
	}()

	select {
	case err := <-serverErr:
		if err != nil {
			return err
		}
	case <-sigCtx.Done():
		fmt.Println("[APP] received shutdown signal")
	}

	fmt.Println("[APP] shutting down gracefully...")

	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer shutdownCancel()

	shutdownErr := r.server.Shutdown(shutdownCtx)
	if shutdownErr != nil {
		fmt.Println("[HTTPS] server shutdown error:", shutdownErr)
	} else {
		fmt.Println("[HTTPS] server stopped")
	}

	_ = r.cron.Stop(shutdownCtx)
	fmt.Println("[CRON] cron scheduler stopped")

	runnerCancel()
	r.runner.Wait(shutdownCtx)
	fmt.Println("[QUEUE] task runner stopped")

	fmt.Println("[APP] shutdown complete")
	return shutdownErr
}
