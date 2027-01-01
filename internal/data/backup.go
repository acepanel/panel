package data

import (
	"context"
	"errors"
	"fmt"
	stdio "io"
	"log/slog"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/samber/lo"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/config"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/storage"
	"github.com/acepanel/panel/v3/pkg/tools"
	"github.com/acepanel/panel/v3/pkg/types"
)

type backupRepo struct {
	hr       string
	t        *gotext.Locale
	conf     *config.Config
	db       *gorm.DB
	log      *slog.Logger
	setting  biz.SettingRepo
	website  biz.WebsiteRepo
	account  biz.BackupAccountRepo
	updating atomic.Bool
}

func NewBackupRepo(
	conf *config.Config,
	db *gorm.DB,
	t *gotext.Locale,
	log *slog.Logger,
	settingRepo biz.SettingRepo,
	websiteRepo biz.WebsiteRepo,
	backupAccountRepo biz.BackupAccountRepo,
) biz.BackupRepo {
	return &backupRepo{
		hr:      "+----------------------------------------------------",
		t:       t,
		conf:    conf,
		db:      db,
		log:     log,
		setting: settingRepo,
		website: websiteRepo,
		account: backupAccountRepo,
	}
}

func (r *backupRepo) List(typ biz.BackupType) ([]*types.BackupFile, error) {
	path := r.GetDefaultPath(typ)
	files, err := os.ReadDir(path)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			return make([]*types.BackupFile, 0), nil
		}
		return nil, err
	}

	list := make([]*types.BackupFile, 0)
	for _, file := range files {
		info, err := file.Info()
		if err != nil {
			continue
		}
		list = append(list, &types.BackupFile{
			Name: file.Name(),
			Path: filepath.Join(path, file.Name()),
			Size: tools.FormatBytes(float64(info.Size())),
			Time: info.ModTime(),
		})
	}

	slices.SortFunc(list, func(a, b *types.BackupFile) int {
		return b.Time.Compare(a.Time)
	})

	return list, nil
}

func (r *backupRepo) Create(ctx context.Context, typ biz.BackupType, target string, storage uint) error {
	return r.create(ctx, typ, target, target, storage)
}

// CreatePath 备份目录，path 为绝对路径
func (r *backupRepo) CreatePath(ctx context.Context, path, name string, storage uint) error {
	return r.create(ctx, biz.BackupTypePath, path, name, storage)
}

func (r *backupRepo) create(ctx context.Context, typ biz.BackupType, target, name string, storage uint) error {
	var backupStorage *biz.BackupStorage
	if storage != 0 {
		var err error
		backupStorage, err = r.account.GetByID(storage)
		if err != nil {
			return err
		}
	} else {
		backupStorage = &biz.BackupStorage{
			Name: r.t.Get("Local Storage"),
			Type: biz.BackupStorageTypeLocal,
			Info: types.BackupStorageInfo{
				Path: filepath.Dir(r.GetDefaultPath(typ)), // 上传时会再拼类型子目录
			},
		}
	}

	client, err := newStorage(r.t, backupStorage)
	if err != nil {
		return err
	}

	start := time.Now()
	name = fmt.Sprintf("%s_%s", name, start.Format("20060102150405"))
	r.print(
		r.hr,
		r.t.Get("★ Start backup [%s]", start.Format(time.DateTime)),
		r.hr,
		r.t.Get("|-Backup type: %s", string(typ)),
		r.t.Get("|-Backup storage: %s", backupStorage.Name),
		r.t.Get("|-Backup target: %s", target),
	)

	err = r.archive(ctx, client, typ, target, name)

	r.print(
		r.t.Get("|-Backup time: %s", time.Since(start).String()),
		r.hr,
	)
	if err != nil {
		r.print(r.t.Get("☆ Backup failed: %v [%s]", err, time.Now().Format(time.DateTime)))
		r.log.Warn(r.t.Get("backup failed"),
			slog.String("type", biz.OperationTypeBackup),
			slog.Uint64("operator_id", biz.OperatorID(ctx)),
			slog.String("backup_type", string(typ)),
			slog.String("target", target),
			slog.Any("err", err),
		)
	} else {
		r.print(r.t.Get("☆ Backup completed [%s]", time.Now().Format(time.DateTime)))
		r.log.Info(r.t.Get("backup created"),
			slog.String("type", biz.OperationTypeBackup),
			slog.Uint64("operator_id", biz.OperatorID(ctx)),
			slog.String("backup_type", string(typ)),
			slog.String("target", target),
		)
	}

	r.print(r.hr)

	return err
}

// archive 导出 target 并压缩上传
func (r *backupRepo) archive(ctx context.Context, client storage.Storage, typ biz.BackupType, target, name string) error {
	tmpDir, err := r.tmpDir()
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(tmpDir) }()
	r.print(r.t.Get("|-Temporary directory: %s", tmpDir))

	dir := tmpDir
	var files []string // 为空时打包整个 dir
	switch typ {
	case biz.BackupTypeWebsite, biz.BackupTypePath:
		dir, err = r.sourceDir(typ, target)
	case biz.BackupTypeMySQL:
		files, err = r.dumpMySQL(ctx, target, tmpDir, name)
	case biz.BackupTypePostgres:
		files, err = r.dumpPostgres(ctx, target, tmpDir, name)
	case biz.BackupTypeClickHouse:
		files, err = r.dumpClickHouse(ctx, target, tmpDir)
	case biz.BackupTypeRedis, biz.BackupTypeValkey:
		files, err = r.dumpRedisLike(ctx, string(typ), tmpDir)
	default:
		err = errors.New(r.t.Get("unknown backup type"))
	}
	if err != nil {
		return err
	}

	name += r.backupExt()
	archive := filepath.Join(tmpDir, name)
	if err = r.compress(ctx, dir, files, archive); err != nil {
		return err
	}

	file, err := os.Open(archive)
	if err != nil {
		return err
	}
	defer func() { _ = file.Close() }()
	if err = r.upload(ctx, client, filepath.Join(string(typ), name), file); err != nil {
		return err
	}
	r.print(r.t.Get("|-Backup file: %s", name))

	return nil
}

// sourceDir 返回网站或目录备份要打包的目录
func (r *backupRepo) sourceDir(typ biz.BackupType, target string) (string, error) {
	if typ == biz.BackupTypeWebsite {
		website, err := r.website.GetByName(target)
		if err != nil {
			return "", err
		}
		return website.Path, nil
	}

	if !io.Exists(target) {
		return "", errors.New(r.t.Get("path does not exist: %s", target))
	}
	if !io.IsDir(target) {
		return "", errors.New(r.t.Get("path is not a directory: %s", target))
	}
	return target, nil
}

func (r *backupRepo) Delete(ctx context.Context, typ biz.BackupType, name string) error {
	path := r.GetDefaultPath(typ)

	file := filepath.Join(path, name)
	if err := io.Remove(file); err != nil {
		return err
	}

	return nil
}

// Restore 恢复备份，backup 可相对于备份目录
func (r *backupRepo) Restore(ctx context.Context, typ biz.BackupType, backup, target string) error {
	if !io.Exists(backup) {
		backup = filepath.Join(r.GetDefaultPath(typ), backup)
	}
	if !io.Exists(backup) {
		return errors.New(r.t.Get("backup file not exists"))
	}
	backup, err := filepath.Abs(backup)
	if err != nil {
		return err
	}

	start := time.Now()
	r.print(
		r.hr,
		r.t.Get("★ Start restore [%s]", start.Format(time.DateTime)),
		r.hr,
		r.t.Get("|-Restore type: %s", string(typ)),
		r.t.Get("|-Restore target: %s", target),
		r.t.Get("|-Backup file: %s", filepath.Base(backup)),
	)

	switch typ {
	case biz.BackupTypeWebsite:
		err = r.restoreWebsite(ctx, backup, target)
	case biz.BackupTypeMySQL:
		err = r.restoreMySQL(ctx, backup, target)
	case biz.BackupTypePostgres:
		err = r.restorePostgres(ctx, backup, target)
	case biz.BackupTypeClickHouse:
		err = r.restoreClickHouse(ctx, backup, target)
	case biz.BackupTypeRedis, biz.BackupTypeValkey:
		err = r.restoreRedisLike(ctx, backup, string(typ))
	case biz.BackupTypePanel:
		err = r.restorePanel(ctx, backup)
	default:
		err = errors.New(r.t.Get("unknown backup type"))
	}

	r.print(r.t.Get("|-Restore time: %s", time.Since(start).String()), r.hr)
	if err != nil {
		r.print(r.t.Get("☆ Restore failed: %v [%s]", err, time.Now().Format(time.DateTime)))
	} else {
		r.print(r.t.Get("☆ Restore completed [%s]", time.Now().Format(time.DateTime)))
	}
	r.print(r.hr)

	return err
}

func (r *backupRepo) restoreWebsite(ctx context.Context, backup, target string) error {
	website, err := r.website.GetByName(target)
	if err != nil {
		return err
	}

	// 暂存目录须与网站目录同分区，rename 才是原子的
	stage, err := os.MkdirTemp(filepath.Dir(website.Path), ".ace-restore-*")
	if err != nil {
		return err
	}
	defer func(path string) { _ = os.RemoveAll(path) }(stage)

	r.print(
		r.t.Get("|-Website path: %s", website.Path),
		r.t.Get("|-Uncompressing backup..."),
	)
	if err = io.UnCompress(ctx, backup, stage); err != nil {
		return err
	}

	entries, err := os.ReadDir(stage)
	if err != nil {
		return err
	}
	if len(entries) == 0 {
		return errors.New(r.t.Get("uncompressed backup is empty, restore aborted"))
	}

	content, err := r.selectWebsiteBackup(ctx, stage)
	if err != nil {
		return err
	}

	r.print(r.t.Get("|-Fixing file permissions..."))
	// 网站用户进不了暂存目录，权限须在移出前修正
	if err = io.ChmodR(ctx, content, 0755); err != nil {
		return err
	}
	_ = io.ChownR(ctx, content, "www", "www")

	r.print(r.t.Get("|-Replacing website files..."))
	if err = io.Remove(website.Path); err != nil {
		return err
	}

	return os.Rename(content, website.Path)
}

// ClearExpired 清理本地过期备份
func (r *backupRepo) ClearExpired(path, name string, save uint) error {
	// path 为绝对路径，以 / 为根复用存储器清理逻辑
	client, err := storage.NewLocal("/")
	if err != nil {
		return err
	}

	return r.clearExpired(context.Background(), client, path, name, save)
}

// ClearStorageExpired 清理备份账号过期备份
func (r *backupRepo) ClearStorageExpired(ctx context.Context, account uint, dir, name string, save uint) error {
	client, err := r.remoteStorage(account)
	if err != nil {
		return err
	}

	return r.clearExpired(ctx, client, dir, name, save)
}

func (r *backupRepo) clearExpired(ctx context.Context, client storage.Storage, dir, name string, save uint) error {
	files, err := client.List(ctx, dir)
	if err != nil {
		return err
	}

	// 名称须整段相等，不能按前缀匹配
	files = lo.Filter(files, func(file storage.File, _ int) bool {
		backupName, _, ok := biz.ParseBackupName(file.Name)
		return ok && (name == "" || backupName == name) && r.isBackupArchive(file.Name)
	})
	slices.SortFunc(files, func(a, b storage.File) int {
		return b.ModTime.Compare(a.ModTime)
	})
	if uint(len(files)) <= save {
		return nil
	}

	// 删除过程不可取消
	deleteCtx := context.WithoutCancel(ctx)
	for _, file := range files[save:] {
		filePath := filepath.Join(dir, file.Name)
		r.print(r.t.Get("|-Cleaning expired file: %s", filePath))
		if err = client.Delete(deleteCtx, filePath); err != nil {
			return errors.New(r.t.Get("Cleanup failed: %v", err))
		}
	}

	return nil
}

// CutoffLog 归档日志 target 并清空原文件
func (r *backupRepo) CutoffLog(ctx context.Context, path, target string) (string, error) {
	if !io.Exists(target) {
		return "", errors.New(r.t.Get("log file %s not exists", target))
	}

	name := strings.TrimSuffix(filepath.Base(target), filepath.Ext(target))
	to := filepath.Join(path, fmt.Sprintf("%s_%s%s", name, time.Now().Format("20060102150405"), r.backupExt()))
	if err := r.compress(ctx, filepath.Dir(target), []string{filepath.Base(target)}, to); err != nil {
		return "", err
	}

	// 原文件只能清空，删除后进程仍占用空间
	if _, err := shell.Execf(ctx, "cat /dev/null > '%s'", target); err != nil {
		return "", err
	}

	return to, nil
}

// CutoffUpload 上传切割日志到备份账号
func (r *backupRepo) CutoffUpload(
	ctx context.Context,
	account uint,
	typ biz.BackupType,
	name string,
	files []string,
) error {
	client, err := r.remoteStorage(account)
	if err != nil {
		return err
	}

	for _, localPath := range files {
		file, err := os.Open(localPath)
		if err != nil {
			return err
		}
		remotePath := filepath.Join("cutoff", string(typ), name, filepath.Base(localPath))
		if putErr := r.upload(ctx, client, remotePath, file); putErr != nil {
			_ = file.Close()
			return putErr
		}
		_ = file.Close()
	}

	return nil
}

func (r *backupRepo) GetDefaultPath(typ biz.BackupType) string {
	backupPath, err := r.setting.Get(biz.SettingKeyBackupPath)
	if err != nil {
		backupPath = filepath.Join(app.Root, "backup")
	}
	path := filepath.Join(backupPath, string(typ))
	_ = os.MkdirAll(path, 0700)
	_ = os.Chmod(path, 0700)
	return path
}

// tmpDir 回退到面板目录而非 /tmp
func (r *backupRepo) tmpDir() (string, error) {
	base := os.Getenv("TMPDIR")
	if base == "" {
		base = filepath.Join(app.Root, "tmp")
		if err := os.MkdirAll(base, 0755); err != nil {
			return "", err
		}
	}
	return os.MkdirTemp(base, "ace-backup-*")
}

// backupExt 根据全局设置返回备份文件扩展名
func (r *backupRepo) backupExt() string {
	format, _ := r.setting.Get(biz.SettingKeyBackupFormat, "tar.xz")
	return "." + format
}

// print 仅在命令行中输出
func (r *backupRepo) print(lines ...string) {
	if !app.IsCli {
		return
	}
	for _, line := range lines {
		fmt.Println(line)
	}
}

// execLimited 按备份设置限制 CPU 用量执行命令
func (r *backupRepo) execLimited(ctx context.Context, env []string, format string, args ...any) error {
	limit, err := r.setting.GetInt(biz.SettingKeyBackupCPULimit, biz.DefaultBackupCPULimit)
	if err != nil {
		return err
	}
	return shell.ExecfLimited(ctx, limit, env, format, args...)
}

func (r *backupRepo) compress(ctx context.Context, dir string, files []string, dst string) error {
	command, err := io.CompressShell(dir, files, dst, false)
	if err != nil {
		return err
	}
	return r.execLimited(ctx, nil, "%s", command)
}

// unpack 解压到临时目录，由调用方删除
func (r *backupRepo) unpack(ctx context.Context, backup string) (string, error) {
	dir, err := r.tmpDir()
	if err != nil {
		return "", err
	}
	r.print(
		r.t.Get("|-Temporary directory: %s", dir),
		r.t.Get("|-Uncompressing backup..."),
	)
	if err = io.UnCompress(ctx, backup, dir); err != nil {
		_ = os.RemoveAll(dir)
		return "", err
	}

	return dir, nil
}

// upload 先传临时名再改名，避免截断文件被当成备份
func (r *backupRepo) upload(ctx context.Context, client storage.Storage, path string, content stdio.Reader) error {
	renamer, ok := client.(storage.Renamer)
	if !ok {
		return client.Put(ctx, path, content)
	}

	tmp := path + ".partial"
	err := client.Put(ctx, tmp, content)
	if err == nil {
		err = renamer.Rename(ctx, tmp, path)
	}
	if err != nil {
		// 清理不跟随取消
		_ = client.Delete(context.WithoutCancel(ctx), tmp)
	}

	return err
}

func (r *backupRepo) remoteStorage(id uint) (storage.Storage, error) {
	account, err := r.account.GetByID(id)
	if err != nil {
		return nil, err
	}

	return newStorage(r.t, account)
}

func (r *backupRepo) isBackupArchive(name string) bool {
	for _, ext := range []string{".tar.xz", ".tar.gz", ".tar.zst", ".zip", ".7z"} {
		if strings.HasSuffix(name, ext) {
			return true
		}
	}
	return false
}
