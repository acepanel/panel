package db

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"

	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
)

func MySQLResetRootPassword(ctx context.Context, password, root string) (err error) {
	_ = systemctl.Stop(ctx, "mysqld")
	// 状态查询失败不能视为已停止
	if run, serr := systemctl.Status(ctx, "mysqld"); serr != nil || run {
		return errors.New("failed to stop MySQL")
	}

	// 收尾须在改环境变量前注册，且不随 ctx 取消
	cleanupCtx := context.WithoutCancel(ctx)
	defer func() {
		_, _ = shell.Execf(cleanupCtx, `systemctl unset-environment MYSQLD_OPTS`)
		if rerr := systemctl.Restart(cleanupCtx, "mysqld"); rerr != nil && err == nil {
			err = fmt.Errorf("failed to restart MySQL: %w", rerr)
		}
	}()

	if _, err = shell.Execf(ctx, `systemctl set-environment MYSQLD_OPTS="--skip-grant-tables --skip-networking"`); err != nil {
		return fmt.Errorf("failed to enter MySQL safe mode: %w", err)
	}

	if err = systemctl.Start(ctx, "mysqld"); err != nil {
		return fmt.Errorf("failed to start MySQL in safe mode: %w", err)
	}

	// 实例启动后 socket 才存在
	socket := ""
	if sock := MySQLSocket(root); sock != "" {
		socket = "--socket=" + shell.Quote(sock)
	}
	// 各语句须在同一会话，清空 sql_mode 使反斜杠转义生效
	statement := "SET SESSION sql_mode=''; FLUSH PRIVILEGES; ALTER USER 'root'@'localhost' IDENTIFIED BY '" + strings.NewReplacer(`\`, `\\`, `'`, `\'`).Replace(password) + "';"
	if _, err = shell.Execf(ctx, "mysql -uroot %s -e %s", socket, shell.Quote(statement)); err != nil {
		return fmt.Errorf("failed to reset MySQL root password: %w", err)
	}

	return nil
}

// MySQLSocket 探测本地 MySQL 的 unix socket 路径
func MySQLSocket(root string) string {
	if _, err := os.Stat("/tmp/mysql.sock"); err == nil {
		return "/tmp/mysql.sock"
	}
	// 只认行首的 socket，排除注释和 mysqlx_socket
	re := regexp.MustCompile(`(?m)^\s*socket\s*=\s*['"]?([^'"\s]+)`)
	for _, conf := range []string{filepath.Join(root, "server/mysql/conf/my.cnf"), "/etc/my.cnf"} {
		content, err := os.ReadFile(conf)
		if err != nil {
			continue
		}
		if matches := re.FindStringSubmatch(string(content)); len(matches) > 1 {
			return matches[1]
		}
	}
	return ""
}
