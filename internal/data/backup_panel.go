package data

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/tools"
)

// CreatePanel 创建面板备份，始终保存在本地
func (r *backupRepo) CreatePanel(ctx context.Context) error {
	start := time.Now()

	backup := filepath.Join(r.GetDefaultPath(biz.BackupTypePanel), fmt.Sprintf("panel_%s.tar.xz", time.Now().Format("20060102150405")))

	// 主库持续写入，须打包一致性快照
	stage, err := r.tmpDir()
	if err != nil {
		return err
	}
	defer func(path string) { _ = os.RemoveAll(path) }(stage)
	snapshot := filepath.Join(stage, "panel/storage/panel.db")
	if err = os.MkdirAll(filepath.Dir(snapshot), 0700); err != nil {
		return err
	}
	if err = r.db.Exec("VACUUM INTO ?", snapshot).Error; err != nil {
		return err
	}
	if err = io.Chmod(snapshot, 0600); err != nil {
		return err
	}

	var files []string
	for _, f := range []string{
		"panel/ace",
		"panel/storage/config.yml",
		"panel/storage/cert.pem",
		"panel/storage/cert.key",
		"panel/storage/customize",
	} {
		if io.Exists(filepath.Join(app.Root, f)) {
			files = append(files, f)
		}
	}

	// 先写临时名再改名，FixPanel 不会选中截断的包
	tmp := backup + ".partial"
	defer func() { _ = os.Remove(tmp) }()

	if _, err = shell.Execf(
		ctx, "tar -cJf '%s' -C '%s' %s -C '%s' panel/storage/panel.db -C /usr/local/sbin acepanel",
		tmp, app.Root, strings.Join(files, " "), stage,
	); err != nil {
		return err
	}
	if err = io.Chmod(tmp, 0600); err != nil {
		return err
	}
	if err = os.Rename(tmp, backup); err != nil {
		return err
	}

	if app.IsCli {
		fmt.Println(r.t.Get("|-Backup time: %s", time.Since(start).String()))
		fmt.Println(r.t.Get("|-Backup file: %s", filepath.Base(backup)))
	}

	return nil
}

func (r *backupRepo) FixPanel(ctx context.Context) error {
	if app.IsCli {
		fmt.Println(r.t.Get("|-Start fixing the panel..."))
	}

	panelBroken := !io.Exists(filepath.Join(app.Root, "panel", "ace")) ||
		!io.Exists(filepath.Join(app.Root, "panel", "storage", "config.yml")) ||
		!io.Exists(filepath.Join(app.Root, "panel", "storage", "panel.db"))
	if !r.quickCheck(r.db) {
		panelBroken = true
	}
	if err := r.db.Exec("PRAGMA wal_checkpoint(TRUNCATE);").Error; err != nil {
		panelBroken = true
	}

	var brokenAuxDBs []string
	for _, name := range []string{"stat", "scan", "tamper", "monitor"} {
		auxDB, err := openDB(name)
		if err != nil {
			brokenAuxDBs = append(brokenAuxDBs, name)
			continue
		}
		ok := r.quickCheck(auxDB)
		if sqlDB, dbErr := auxDB.DB(); dbErr == nil {
			_ = sqlDB.Close()
		}
		if !ok {
			brokenAuxDBs = append(brokenAuxDBs, name)
		}
	}

	if !panelBroken && len(brokenAuxDBs) == 0 {
		return errors.New(r.t.Get("Files are normal and do not need to be repaired, please run acepanel update to update the panel"))
	}

	// 停止面板后的修复不可取消
	ctx = context.WithoutCancel(ctx)
	if err := systemctl.Stop(ctx, "acepanel"); err != nil {
		return errors.New(r.t.Get("Failed to stop panel: %v", err))
	}

	// 辅助库会自动重建
	for _, name := range brokenAuxDBs {
		dbPath := filepath.Join(app.Root, "panel", "storage", name+".db")
		if removeErr := io.Remove(dbPath); removeErr != nil {
			return errors.New(r.t.Get("Failed to remove %s.db: %v", name, removeErr))
		}
		if app.IsCli {
			fmt.Println(r.t.Get("|-Found %s.db is abnormal, removed it", name))
		}
	}

	if !panelBroken {
		if err := systemctl.Start(ctx, "acepanel"); err != nil {
			return errors.New(r.t.Get("Failed to start panel: %v", err))
		}
		if app.IsCli {
			fmt.Println(r.t.Get("|-Fix completed"))
		}
		return nil
	}

	files, err := os.ReadDir(r.GetDefaultPath(biz.BackupTypePanel))
	if err != nil {
		return err
	}
	var list []os.FileInfo
	for _, file := range files {
		if !r.isBackupArchive(file.Name()) {
			continue
		}
		info, infoErr := file.Info()
		if infoErr != nil {
			continue
		}
		list = append(list, info)
	}
	slices.SortFunc(list, func(a os.FileInfo, b os.FileInfo) int {
		return int(b.ModTime().Unix() - a.ModTime().Unix())
	})
	if len(list) == 0 {
		return errors.New(r.t.Get("No backup file found, unable to automatically repair"))
	}
	latest := list[0]
	latestPath := filepath.Join(r.GetDefaultPath(biz.BackupTypePanel), latest.Name())
	if app.IsCli {
		fmt.Println(r.t.Get("|-Backup file used: %s", latest.Name()))
	}

	return r.restorePanel(ctx, latestPath)
}

// quickCheck 检测 SQLite 数据库是否损坏
func (r *backupRepo) quickCheck(db *gorm.DB) bool {
	var result string
	if err := db.Raw("PRAGMA quick_check").Row().Scan(&result); err != nil {
		return false
	}
	return result == "ok"
}

// restorePanel 覆盖当前面板后延迟重启
func (r *backupRepo) restorePanel(ctx context.Context, backup string) error {
	// 覆盖运行中的面板文件期间不可取消
	ctx = context.WithoutCancel(ctx)
	if app.IsCli {
		fmt.Println(r.t.Get("|-Unzip backup file..."))
	}
	tmp, err := os.MkdirTemp(app.Root, ".panel-fix-*")
	if err != nil {
		return errors.New(r.t.Get("Failed to create temporary directory: %v", err))
	}
	defer func() { _ = io.Remove(tmp) }()
	if err = io.UnCompress(ctx, backup, tmp); err != nil {
		return errors.New(r.t.Get("Unzip backup file failed: %v", err))
	}

	if app.IsCli {
		fmt.Println(r.t.Get("|-Move backup file..."))
	}
	if io.Exists(filepath.Join(tmp, "panel")) && io.IsDir(filepath.Join(tmp, "panel")) {
		// 保留当前的自定义编译参数
		customize := filepath.Join(app.Root, "panel", "storage", "customize")
		keep := filepath.Join(app.Root, ".customize-keep")
		_ = io.Remove(keep)
		if io.Exists(customize) {
			_ = io.Mv(ctx, customize, keep)
		}
		if err := io.Remove(filepath.Join(app.Root, "panel")); err != nil {
			return errors.New(r.t.Get("Remove panel file failed: %v", err))
		}
		if err := io.Mv(ctx, filepath.Join(tmp, "panel"), filepath.Join(app.Root, "panel")); err != nil {
			return errors.New(r.t.Get("Move panel file failed: %v", err))
		}
		if io.Exists(keep) {
			_ = io.Remove(customize)
			_ = io.Mv(ctx, keep, customize)
		}
	}
	if io.Exists(filepath.Join(tmp, "acepanel")) {
		if err := io.Mv(ctx, filepath.Join(tmp, "acepanel"), "/usr/local/sbin/acepanel"); err != nil {
			return errors.New(r.t.Get("Move acepanel file failed: %v", err))
		}
	}

	if !io.Exists("/etc/systemd/system/acepanel.service") {
		if _, err := shell.Execf(ctx, `wget -O /etc/systemd/system/acepanel.service https://%s/acepanel.service && sed -i "s|/opt/ace|%s|g" /etc/systemd/system/acepanel.service`, r.conf.App.DownloadEndpoint, app.Root); err != nil {
			return err
		}
	}

	if app.IsCli {
		fmt.Println(r.t.Get("|-Set key file permissions..."))
	}
	if err := io.ChmodR(ctx, filepath.Join(app.Root, "panel"), 0700); err != nil {
		return err
	}
	if err := io.Chmod(filepath.Join(app.Root, "panel", "storage", "config.yml"), 0600); err != nil {
		return err
	}
	if err := io.Chmod(filepath.Join(app.Root, "panel", "storage", "panel.db"), 0600); err != nil {
		return err
	}
	if err := io.Chmod("/etc/systemd/system/acepanel.service", 0644); err != nil {
		return err
	}
	if err := io.Chmod("/usr/local/sbin/acepanel", 0700); err != nil {
		return err
	}

	if app.IsCli {
		fmt.Println(r.t.Get("|-Fix completed"))
	}

	tools.RestartPanel(ctx)
	return nil
}

func (r *backupRepo) UpdatePanel(ctx context.Context, version, url, checksum string, progress func(biz.UpdateProgress)) error {
	report := func(step biz.UpdateStep, message string) {
		if progress != nil {
			progress(biz.UpdateProgress{Step: step, Message: message})
		}
	}

	if !r.updating.CompareAndSwap(false, true) {
		return errors.New(r.t.Get("panel is already updating, please try again later"))
	}
	defer r.updating.Store(false)

	panelDir := filepath.Join(app.Root, "panel")
	workDir := filepath.Join(panelDir, ".update-work") // 须与 panel 同分区，不能用 /tmp
	newDir := filepath.Join(workDir, "new")
	name := filepath.Base(url)

	rollback := func(err error) error {
		_ = io.Remove(workDir)
		app.Status.Store(app.StatusNormal)
		return err
	}

	app.Status.Store(app.StatusUpgrade)

	report(biz.UpdateStepPrepare, r.t.Get("Preparing to update to %s...", version))
	if err := io.Remove(workDir); err != nil {
		return rollback(errors.New(r.t.Get("Failed to clean up temporary directory: %v", err)))
	}
	if err := r.db.Exec("PRAGMA wal_checkpoint(TRUNCATE);").Error; err != nil {
		return rollback(errors.New(r.t.Get("Failed to optimize database: %v", err)))
	}

	report(biz.UpdateStepBackup, r.t.Get("Backing up panel data..."))
	if err := r.CreatePanel(ctx); err != nil {
		r.log.Warn(r.t.Get("failed to backup panel before update"), slog.Any("err", err))
	}

	if err := os.MkdirAll(workDir, 0700); err != nil {
		return rollback(errors.New(r.t.Get("Failed to create temporary directory: %v", err)))
	}
	downloading := r.t.Get("Downloading new version...")
	report(biz.UpdateStepDownload, downloading)
	if err := r.downloadPanel(ctx, workDir, name, url, func(percent int, speed string) {
		if progress != nil {
			progress(biz.UpdateProgress{Step: biz.UpdateStepDownload, Message: downloading, Percent: percent, Speed: speed})
		}
	}); err != nil {
		return rollback(errors.New(r.t.Get("Download failed: %v", err)))
	}
	if _, err := shell.Execf(ctx, "aria2c -c --file-allocation=none --allow-overwrite=true --auto-file-renaming=false --retry-wait=5 --max-tries=5 -x 1 -s 1 -k 1M -d %s -o %s %s", workDir, name+".sha256", checksum); err != nil {
		return rollback(errors.New(r.t.Get("Download failed: %v", err)))
	}
	if !io.Exists(filepath.Join(workDir, name)) || !io.Exists(filepath.Join(workDir, name+".sha256")) {
		return rollback(errors.New(r.t.Get("Download file check failed")))
	}

	report(biz.UpdateStepVerify, r.t.Get("Verifying download file..."))
	check, err := shell.ExecfWithDir(ctx, workDir, "sha256sum -c %s --ignore-missing", name+".sha256")
	if err == nil && check != name+": OK" {
		err = fmt.Errorf("unexpected sha256sum output: %s", check)
	}
	if err != nil {
		return rollback(errors.New(r.t.Get("Verify download file failed: %v", err)))
	}

	report(biz.UpdateStepExtract, r.t.Get("Extracting new version..."))
	if err := io.UnCompress(ctx, filepath.Join(workDir, name), newDir); err != nil {
		return rollback(errors.New(r.t.Get("Unzip new version failed: %v", err)))
	}
	if !io.Exists(filepath.Join(newDir, "ace")) {
		return rollback(errors.New(r.t.Get("Unzip new version failed, missing file")))
	}

	// 替换运行中的面板文件期间不可取消
	applyCtx := context.WithoutCancel(ctx)
	report(biz.UpdateStepApply, r.t.Get("Applying update..."))
	if err := r.applyUpdate(applyCtx, newDir); err != nil {
		return rollback(errors.New(r.t.Get("Applying update failed: %v", err)))
	}

	report(biz.UpdateStepFinish, r.t.Get("Finishing up..."))
	if err := r.finishUpdate(applyCtx, version); err != nil {
		return rollback(errors.New(r.t.Get("Finishing update failed: %v", err)))
	}

	_ = io.Remove(workDir)
	report(biz.UpdateStepDone, r.t.Get("Update completed"))

	// 面板由调用方重启
	return nil
}

// downloadPanel 下载安装包，每秒回报一次进度
func (r *backupRepo) downloadPanel(ctx context.Context, dir, name, url string, progress func(percent int, speed string)) error {
	out, err := shell.ExecWithPipe(ctx, fmt.Sprintf("aria2c -c --file-allocation=none --allow-overwrite=true --auto-file-renaming=false --retry-wait=5 --max-tries=5 --summary-interval=1 -x 16 -s 16 -k 1M -d %s -o %s %s", dir, name, url))
	if err != nil {
		return err
	}
	defer func() { _ = out.Close() }()

	var reason string
	scanner := bufio.NewScanner(out)
	for scanner.Scan() {
		line := scanner.Text()
		if percent, speed := r.aria2Progress(line); percent > 0 {
			progress(percent, speed)
		} else if strings.Contains(line, "errorCode=") {
			reason = strings.TrimSpace(line)
		}
	}
	if err = scanner.Err(); err != nil {
		return fmt.Errorf("%w %s", err, reason)
	}
	return nil
}

var aria2Summary = regexp.MustCompile(`^\[#\w+ \S+\((\d+)%\).* DL:([\w.]+)`)

// aria2Progress 解析形如 [#666c8f 11MiB/32MiB(34%) CN:16 DL:4.6MiB ETA:4s] 的行，其余的返回 0
func (r *backupRepo) aria2Progress(line string) (int, string) {
	match := aria2Summary.FindStringSubmatch(line)
	if match == nil {
		return 0, ""
	}
	percent, _ := strconv.Atoi(match[1])
	return percent, match[2] + "/s"
}

// applyUpdate 用新版本替换程序文件
func (r *backupRepo) applyUpdate(ctx context.Context, newDir string) error {
	entries, err := os.ReadDir(newDir)
	if err != nil {
		return err
	}
	panelDir := filepath.Join(app.Root, "panel")
	for _, e := range entries {
		name := e.Name()
		if name == "storage" {
			continue
		}
		src := filepath.Join(newDir, name)
		if name == "cli" {
			// 先 cp 保证原子替换
			tmp := "/usr/local/sbin/.acepanel.new"
			if err = io.Cp(ctx, src, tmp); err != nil {
				return err
			}
			if err = io.Mv(ctx, tmp, "/usr/local/sbin/acepanel"); err != nil {
				return err
			}
			continue
		}
		if err = io.Mv(ctx, src, filepath.Join(panelDir, name)); err != nil {
			return err
		}
	}
	return nil
}

func (r *backupRepo) finishUpdate(ctx context.Context, version string) error {
	panelDir := filepath.Join(app.Root, "panel")
	serviceFile := "/etc/systemd/system/acepanel.service"

	tmpService := serviceFile + ".new"
	if _, err := shell.Execf(ctx, `wget -O %s https://%s/acepanel.service`, tmpService, r.conf.App.DownloadEndpoint); err == nil {
		_, _ = shell.Execf(ctx, `sed -i "s|/opt/ace|%s|g" %s`, app.Root, tmpService)
		if out, _ := shell.Execf(ctx, "grep -c ExecStart %s", tmpService); strings.TrimSpace(out) != "0" {
			_ = io.Mv(ctx, tmpService, serviceFile)
		}
	}
	_ = io.Remove(tmpService)
	if !io.Exists(serviceFile) {
		return errors.New(r.t.Get("panel service file is missing"))
	}
	if !io.Exists(filepath.Join(panelDir, "ace")) {
		return errors.New(r.t.Get("panel binary is missing after update"))
	}
	_, _ = shell.Execf(ctx, "systemctl daemon-reload")

	_, _ = shell.Exec(ctx, shell.RemoteScript("https://"+r.conf.App.DownloadEndpoint+"/auto_update.sh"))

	// 后置脚本之后再写版本号
	if err := r.setting.Set(biz.SettingKeyVersion, version); err != nil {
		return err
	}

	_ = io.Chmod(filepath.Join(panelDir, "ace"), 0700)
	_ = io.Chmod("/usr/local/sbin/acepanel", 0700)
	_ = io.Chmod(serviceFile, 0644)
	_ = io.Remove(filepath.Join(panelDir, "config.example.yml"))

	// 修正从 staging 继承的 SELinux 上下文
	_, _ = shell.Execf(ctx, "restorecon %s /usr/local/sbin/acepanel %s", filepath.Join(panelDir, "ace"), serviceFile)

	return nil
}
