package data

import (
	"context"
	"errors"
	"fmt"
	"path/filepath"
	"strconv"
	"strings"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/utils/str"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/os"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/types"
)

// cronLockSkipCode flock 抢锁失败退出码
const cronLockSkipCode = 200

type cronRepo struct {
	t  *gotext.Locale
	db *gorm.DB
}

func NewCronRepo(db *gorm.DB, t *gotext.Locale) biz.CronRepo {
	return &cronRepo{
		t:  t,
		db: db,
	}
}

func (r *cronRepo) Count() (int64, error) {
	var count int64
	if err := r.db.Model(&biz.Cron{}).Count(&count).Error; err != nil {
		return 0, err
	}

	return count, nil
}

func (r *cronRepo) List(page, limit uint) ([]*biz.Cron, int64, error) {
	cron := make([]*biz.Cron, 0)
	var total int64
	err := r.db.Model(&biz.Cron{}).Order("id desc").Count(&total).Offset(int((page - 1) * limit)).Limit(int(limit)).Find(&cron).Error
	return cron, total, err
}

func (r *cronRepo) Get(id uint) (*biz.Cron, error) {
	cron := new(biz.Cron)
	if err := r.db.Where("id = ?", id).First(cron).Error; err != nil {
		return nil, err
	}

	return cron, nil
}

func (r *cronRepo) Create(cron *biz.Cron) error {
	return r.db.Create(cron).Error
}

func (r *cronRepo) Save(cron *biz.Cron) error {
	return r.db.Save(cron).Error
}

func (r *cronRepo) Delete(cron *biz.Cron) error {
	return r.db.Delete(cron).Error
}

func (r *cronRepo) GenerateScript(typ string, config types.CronConfig, rawScript string) string {
	if typ == "shell" {
		return rawScript
	}

	var sb strings.Builder
	sb.WriteString("#!/bin/bash\nexport PATH=/bin:/sbin:/usr/bin:/usr/sbin:/usr/local/bin:/usr/local/sbin:$PATH\n\n")

	switch typ {
	case "backup":
		for _, target := range config.Targets {
			switch config.Type {
			case "website":
				_, _ = fmt.Fprintf(&sb, "acepanel backup website -n '%s' -s '%d'\n", target, config.Storage)
			case "mysql", "postgresql", "clickhouse", "redis", "valkey":
				_, _ = fmt.Fprintf(&sb, "acepanel backup database -t '%s' -n '%s' -s '%d'\n", config.Type, target, config.Storage)
			case "path":
				_, _ = fmt.Fprintf(&sb, "acepanel backup path -p '%s' -n '%s' -s '%d'\n", target, config.BackupNameOf(target), config.Storage)
			}
		}
		for _, target := range config.Targets {
			switch config.Type {
			case "website":
				_, _ = fmt.Fprintf(&sb, "acepanel backup clear -t website -f '%s' -k '%d' -s '%d'\n", target, config.Keep, config.Storage)
			case "mysql", "postgresql", "clickhouse", "redis", "valkey":
				_, _ = fmt.Fprintf(&sb, "acepanel backup clear -t '%s' -f '%s' -k '%d' -s '%d'\n", config.Type, target, config.Keep, config.Storage)
			case "path":
				_, _ = fmt.Fprintf(&sb, "acepanel backup clear -t path -f '%s' -k '%d' -s '%d'\n", config.BackupNameOf(target), config.Keep, config.Storage)
			}
		}
	case "cutoff":
		for _, target := range config.Targets {
			switch config.Type {
			case "website":
				_, _ = fmt.Fprintf(&sb, "acepanel cutoff website -n '%s' -s '%d'\n", target, config.Storage)
			case "container":
				_, _ = fmt.Fprintf(&sb, "acepanel cutoff container -n '%s' -s '%d'\n", target, config.Storage)
			}
		}
		for _, target := range config.Targets {
			switch config.Type {
			case "website":
				_, _ = fmt.Fprintf(&sb, "acepanel cutoff clear -t website -n '%s' -k '%d' -s '%d'\n", target, config.Keep, config.Storage)
			case "container":
				_, _ = fmt.Fprintf(&sb, "acepanel cutoff clear -t container -n '%s' -k '%d' -s '%d'\n", target, config.Keep, config.Storage)
			}
		}
	case "url":
		method := config.Method
		if method == "" {
			method = "GET"
		}
		_, _ = fmt.Fprintf(&sb, "curl -sSL -X %s", method)
		if config.Timeout > 0 {
			_, _ = fmt.Fprintf(&sb, " --connect-timeout %d", config.Timeout)
		}
		if config.Insecure {
			sb.WriteString(" -k")
		}
		if config.Retries > 0 {
			_, _ = fmt.Fprintf(&sb, " --retry %d", config.Retries)
		}
		for key, value := range config.Headers {
			_, _ = fmt.Fprintf(&sb, " -H '%s: %s'", strings.ReplaceAll(key, "'", "'\"'\"'"), strings.ReplaceAll(value, "'", "'\"'\"'"))
		}
		if config.Body != "" {
			_, _ = fmt.Fprintf(&sb, " -d '%s'", strings.ReplaceAll(config.Body, "'", "'\"'\"'"))
		}
		_, _ = fmt.Fprintf(&sb, " '%s'\n", strings.ReplaceAll(config.URL, "'", "'\"'\"'"))
	case "synctime":
		sb.WriteString("acepanel sync-time\n")
	}

	return sb.String()
}

// WriteNewScript 返回随机命名的脚本与日志路径
func (r *cronRepo) WriteNewScript(ctx context.Context, script string) (string, string, error) {
	shellDir := app.Root + "/server/cron/"
	shellLogDir := app.Root + "/server/cron/logs/"
	shellFile := str.Random(16)
	if err := io.Write(filepath.Join(shellDir, shellFile+".sh"), script, 0700); err != nil {
		return "", "", err
	}
	_, _ = shell.Execf(ctx, "dos2unix %s%s.sh", shellDir, shellFile)

	return shellDir + shellFile + ".sh", shellLogDir + shellFile + ".log", nil
}

func (r *cronRepo) WriteScript(path, script string) error {
	return io.Write(path, script, 0700)
}

func (r *cronRepo) Dos2Unix(ctx context.Context, path string) error {
	if out, err := shell.Execf(ctx, "dos2unix %s", path); err != nil {
		return errors.New(out)
	}

	return nil
}

// AddToSystem 写入 crontab
func (r *cronRepo) AddToSystem(ctx context.Context, cron *biz.Cron) error {
	cmd := cron.Shell
	if cron.Config.Flock {
		lockFile := strings.TrimSuffix(cron.Shell, ".sh") + ".lock"
		// -E 区分抢锁失败与脚本失败
		cmd = fmt.Sprintf("flock -xn -E %d %s %s", cronLockSkipCode, lockFile, cron.Shell)
	}

	// 秒级任务由每分钟触发的 wrapper 内部循环模拟
	spec := cron.Time
	seconds := r.parseSeconds(cron.Time)
	if seconds > 0 {
		spec = "* * * * *"
	}

	wrapperPath := strings.TrimSuffix(cron.Shell, ".sh") + "_wrapper.sh"
	if err := io.Write(wrapperPath, r.generateWrapper(cron.ID, cmd, cron.Log, seconds), 0700); err != nil {
		return err
	}
	if _, err := shell.Execf(ctx, `( crontab -l | grep -v -F "%s"; echo "%s %s" ) | crontab -`, wrapperPath, spec, wrapperPath); err != nil {
		return err
	}

	return r.restartCron(ctx)
}

func (r *cronRepo) DeleteFromSystem(ctx context.Context, cron *biz.Cron) error {
	wrapperPath := strings.TrimSuffix(cron.Shell, ".sh") + "_wrapper.sh"
	_, _ = shell.Execf(ctx, `( crontab -l | grep -v -F "%s" ) | crontab -`, wrapperPath)
	_ = io.Remove(wrapperPath)

	// 清理不经 wrapper 的 crontab 条目
	if _, err := shell.Execf(ctx, `( crontab -l | grep -v -F "%s >> %s 2>&1" ) | crontab -`, cron.Shell, cron.Log); err != nil {
		return err
	}

	return r.restartCron(ctx)
}

// RemoveFiles 删除脚本、日志及关联文件
func (r *cronRepo) RemoveFiles(ctx context.Context, cron *biz.Cron) error {
	if err := io.Remove(cron.Shell); err != nil {
		return err
	}
	base := strings.TrimSuffix(cron.Shell, ".sh")
	_ = io.Remove(base + ".lock")
	_ = io.Remove(base + "_wrapper.sh")
	_ = io.Remove(cron.Log)

	return nil
}

// parseSeconds 返回秒级间隔，非秒级任务为 0
func (r *cronRepo) parseSeconds(time string) int {
	fields := strings.Fields(time)
	if len(fields) != 6 {
		return 0
	}

	// 首字段为秒，其余须全为 *
	for _, f := range fields[1:] {
		if f != "*" {
			return 0
		}
	}

	second := fields[0]
	if second == "*" {
		return 1
	}
	if strings.HasPrefix(second, "*/") {
		n, err := strconv.Atoi(second[2:])
		if err != nil || n <= 0 || n > 59 {
			return 0
		}
		return n
	}

	return 0
}

// generateWrapper 生成上报失败的包装脚本
func (r *cronRepo) generateWrapper(id uint, cmd, logFile string, seconds int) string {
	// 补全 crontab 的极简 PATH
	const wrapperPathEnv = "export PATH=/bin:/sbin:/usr/bin:/usr/sbin:/usr/local/bin:/usr/local/sbin:$PATH"

	if seconds <= 0 {
		return fmt.Sprintf(`#!/bin/bash
%s

%s >> %s 2>&1
code=$?
if [ $code -ne 0 ] && [ $code -ne %d ]; then
    acepanel cron failed -i %d -c $code >/dev/null 2>&1
fi
exit $code
`, wrapperPathEnv, cmd, logFile, cronLockSkipCode, id)
	}

	// 后台子进程的退出码经标记文件汇总
	count := 60 / seconds
	return fmt.Sprintf(`#!/bin/bash
%s

INTERVAL=%d
COUNT=%d
FLAG=$(mktemp)
for i in $(seq 1 $COUNT); do
    ( %s >> %s 2>&1; c=$?; [ $c -ne 0 ] && [ $c -ne %d ] && echo $c >> "$FLAG" ) &
    [ $i -lt $COUNT ] && sleep $INTERVAL
done
wait
if [ -s "$FLAG" ]; then
    acepanel cron failed -i %d -c "$(tail -n 1 "$FLAG")" >/dev/null 2>&1
fi
rm -f "$FLAG"
`, wrapperPathEnv, seconds, count, cmd, logFile, cronLockSkipCode, id)
}

func (r *cronRepo) restartCron(ctx context.Context) error {
	if os.IsRHEL() {
		return systemctl.Restart(ctx, "crond")
	}

	if os.IsDebian() || os.IsUbuntu() {
		return systemctl.Restart(ctx, "cron")
	}

	return errors.New(r.t.Get("unsupported system"))
}
