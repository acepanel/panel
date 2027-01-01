package data

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/samber/lo"
	"github.com/spf13/cast"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/db"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
	"github.com/acepanel/panel/v3/pkg/tools"
)

// redisLikeConf 从配置文件读取的实例参数
type redisLikeConf struct {
	kind       string // redis 或 valkey
	cli        string
	env        []string // 密码
	dataDir    string
	confPath   string
	port       string
	appendonly bool
}

// dumpMySQL 导出到 dir，返回生成的文件名
func (r *backupRepo) dumpMySQL(ctx context.Context, target, dir, name string) ([]string, error) {
	mysql, rootPassword, err := r.openMySQL(ctx, target)
	if err != nil {
		return nil, err
	}
	defer mysql.Close()

	var gtidMode string
	dumpArgs := "--single-transaction --quick --routines --events --max-allowed-packet=1G"
	if mysql.QueryRow(ctx, `SELECT @@gtid_mode`).Scan(&gtidMode) == nil {
		dumpArgs += " --set-gtid-purged=OFF"
	}
	name += ".sql"
	if err = r.execLimited(
		ctx, []string{"MYSQL_PWD=" + rootPassword},
		`mysqldump -u root %s '%s' > '%s'`,
		dumpArgs,
		target,
		filepath.Join(dir, name),
	); err != nil {
		return nil, err
	}

	return []string{name}, nil
}

func (r *backupRepo) restoreMySQL(ctx context.Context, backup, target string) error {
	mysql, rootPassword, err := r.openMySQL(ctx, target)
	if err != nil {
		return err
	}
	defer mysql.Close()

	backup, cleanDir, err := r.prepareDatabaseBackup(ctx, backup, target)
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(cleanDir) }()

	r.print(r.t.Get("|-Importing SQL into database..."))
	return r.importFile(ctx, backup, "mysql", []string{"MYSQL_PWD=" + rootPassword}, []string{"-u", "root", "--max-allowed-packet=1G", "--database=" + target})
}

// openMySQL 以 root 连接并确认目标库存在
func (r *backupRepo) openMySQL(ctx context.Context, target string) (*db.MySQL, string, error) {
	password, err := r.setting.Get(biz.SettingKeyMySQLRootPassword)
	if err != nil {
		return nil, "", err
	}
	mysql, err := db.NewMySQL(ctx, "root", password, db.MySQLSocket(app.Root), db.TLSDisabled, "unix")
	if err != nil {
		return nil, "", err
	}
	if exist, _ := mysql.DatabaseExists(ctx, target); !exist {
		mysql.Close()
		return nil, "", errors.New(r.t.Get("database does not exist: %s", target))
	}

	return mysql, password, nil
}

func (r *backupRepo) dumpPostgres(ctx context.Context, target, dir, name string) ([]string, error) {
	postgresPassword, port, err := r.checkPostgres(ctx, target)
	if err != nil {
		return nil, err
	}

	name += ".sql"
	if err = r.execLimited(
		ctx, []string{"PGPASSWORD=" + postgresPassword},
		`pg_dump -h 127.0.0.1 -p %d -U postgres --clean --if-exists '%s' > '%s'`,
		port,
		target,
		filepath.Join(dir, name),
	); err != nil {
		return nil, err
	}

	return []string{name}, nil
}

func (r *backupRepo) restorePostgres(ctx context.Context, backup, target string) error {
	postgresPassword, port, err := r.checkPostgres(ctx, target)
	if err != nil {
		return err
	}

	cleanDir := ""
	if !r.postgresArchive(backup) {
		backup, cleanDir, err = r.prepareDatabaseBackup(ctx, backup, target)
		if err != nil {
			return err
		}
	}
	defer func() { _ = os.RemoveAll(cleanDir) }()

	r.print(r.t.Get("|-Importing PostgreSQL backup..."))
	if r.postgresArchive(backup) {
		command := shell.Command(ctx, "pg_restore", "--exit-on-error", "-h", "127.0.0.1", "-p", cast.ToString(port), "-U", "postgres", "--dbname="+target, backup)
		command.Env = append(command.Env, "PGPASSWORD="+postgresPassword)
		if output, restoreErr := command.CombinedOutput(); restoreErr != nil {
			return fmt.Errorf("%w: %s", restoreErr, strings.TrimSpace(string(output)))
		}
		return nil
	}
	return r.importFile(ctx, backup, "psql", []string{"PGPASSWORD=" + postgresPassword},
		[]string{"-h", "127.0.0.1", "-p", cast.ToString(port), "-U", "postgres", "-v", "ON_ERROR_STOP=1", "--single-transaction", "--dbname=" + target})
}

// checkPostgres 确认目标库存在并返回密码与端口
func (r *backupRepo) checkPostgres(ctx context.Context, target string) (string, uint, error) {
	password, err := r.setting.Get(biz.SettingKeyPostgresPassword)
	if err != nil {
		return "", 0, err
	}
	port := db.PostgresPort(app.Root)
	postgres, err := db.NewPostgres(ctx, "postgres", password, "127.0.0.1", port, db.TLSDisabled)
	if err != nil {
		return "", 0, err
	}
	defer postgres.Close()
	if exist, _ := postgres.DatabaseExists(ctx, target); !exist {
		return "", 0, errors.New(r.t.Get("database does not exist: %s", target))
	}

	return password, port, nil
}

func (r *backupRepo) dumpClickHouse(ctx context.Context, target, dir string) ([]string, error) {
	conn, _, err := r.clickHouseConn(ctx, target)
	if err != nil {
		return nil, err
	}

	// 视图须排在数据表之后
	dataTables, err := r.clickHouseTables(ctx, conn, target, false)
	if err != nil {
		return nil, err
	}
	views, err := r.clickHouseTables(ctx, conn, target, true)
	if err != nil {
		return nil, err
	}

	// 去掉库名限定，恢复时由 --database 指定目标库
	var schema strings.Builder
	for _, tbl := range slices.Concat(dataTables, views) {
		create, err := shell.Execf(ctx, "clickhouse-client %s --query \"SELECT create_table_query FROM system.tables WHERE database = '%s' AND name = '%s' FORMAT TabSeparatedRaw\"", conn, target, tbl)
		if err != nil {
			return nil, err
		}
		stmt := strings.TrimSpace(create)
		stmt = strings.ReplaceAll(stmt, fmt.Sprintf("`%s`.", target), "")
		stmt = strings.ReplaceAll(stmt, target+".", "")
		schema.WriteString(stmt)
		schema.WriteString(";\n")
	}
	if err = io.Write(filepath.Join(dir, "schema.sql"), schema.String(), 0644); err != nil {
		return nil, err
	}

	files := []string{"schema.sql"}
	for _, tbl := range dataTables {
		dataFile := tbl + ".native"
		if err = r.execLimited(ctx, nil, "clickhouse-client %s --query 'SELECT * FROM `%s`.`%s` FORMAT Native' > '%s'", conn, target, tbl, filepath.Join(dir, dataFile)); err != nil {
			return nil, err
		}
		files = append(files, dataFile)
	}

	return files, nil
}

// clickHouseTables 列出库中的数据表或视图
func (r *backupRepo) clickHouseTables(ctx context.Context, conn, database string, onlyView bool) ([]string, error) {
	op := "NOT LIKE"
	if onlyView {
		op = "LIKE"
	}
	out, err := shell.Execf(ctx, "clickhouse-client %s --query \"SELECT name FROM system.tables WHERE database = '%s' AND NOT is_temporary AND engine %s '%%View%%' ORDER BY name FORMAT TabSeparated\"", conn, database, op)
	if err != nil {
		return nil, err
	}

	var tables []string
	for line := range strings.SplitSeq(out, "\n") {
		if l := strings.TrimSpace(line); l != "" {
			tables = append(tables, l)
		}
	}
	return tables, nil
}

func (r *backupRepo) restoreClickHouse(ctx context.Context, backup, target string) error {
	_, password, err := r.clickHouseConn(ctx, target)
	if err != nil {
		return err
	}
	importFile := func(path string, args ...string) error {
		return r.importFile(ctx, path, "clickhouse-client", nil, append([]string{
			"--host", "127.0.0.1", "--port", "9000", "--user", "default", "--password", password, "--database", target,
		}, args...))
	}

	if strings.HasSuffix(backup, ".sql") {
		r.print(r.t.Get("|-Importing SQL into database..."))
		return importFile(backup, "--multiquery")
	}

	dir, err := r.unpack(ctx, backup)
	if err != nil {
		return err
	}
	defer func() { _ = os.RemoveAll(dir) }()

	schemaPath := filepath.Join(dir, "schema.sql")
	if io.Exists(schemaPath) {
		r.print(r.t.Get("|-Restoring schema..."))
		if err = importFile(schemaPath, "--multiquery"); err != nil {
			return err
		}
	}

	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, entry := range entries {
		tbl, ok := strings.CutSuffix(entry.Name(), ".native")
		if entry.IsDir() || !ok {
			continue
		}
		r.print(r.t.Get("|-Importing table: %s", tbl))
		if err = importFile(filepath.Join(dir, entry.Name()), "--query", fmt.Sprintf("INSERT INTO `%s` FORMAT Native", tbl)); err != nil {
			return err
		}
	}

	return nil
}

// clickHouseConn 确认库存在并返回连接参数
func (r *backupRepo) clickHouseConn(ctx context.Context, target string) (string, string, error) {
	password, err := r.setting.Get(biz.SettingKeyClickHouseDefaultPassword)
	if err != nil {
		return "", "", err
	}
	conn := fmt.Sprintf("--host 127.0.0.1 --port 9000 --user default --password '%s'", password)

	exist, err := shell.Execf(ctx, "clickhouse-client %s --query \"SELECT count() FROM system.databases WHERE name = '%s'\"", conn, target)
	if err != nil {
		return "", "", err
	}
	if strings.TrimSpace(exist) == "0" {
		return "", "", errors.New(r.t.Get("database does not exist: %s", target))
	}

	return conn, password, nil
}

// dumpRedisLike 导出整实例 RDB 快照
func (r *backupRepo) dumpRedisLike(ctx context.Context, kind, dir string) ([]string, error) {
	conf, err := r.loadRedisLikeConf(kind)
	if err != nil {
		return nil, err
	}

	rdb := filepath.Join(dir, "dump.rdb")
	if err = r.execLimited(ctx, conf.env, "%s -h 127.0.0.1 -p %s --rdb '%s'", conf.cli, conf.port, rdb); err != nil {
		return nil, err
	}
	if !io.Exists(rdb) {
		return nil, errors.New(r.t.Get("failed to export RDB snapshot"))
	}

	return []string{"dump.rdb"}, nil
}

// restoreRedisLike 恢复整实例 RDB 快照
func (r *backupRepo) restoreRedisLike(ctx context.Context, backup, kind string) error {
	conf, err := r.loadRedisLikeConf(kind)
	if err != nil {
		return err
	}

	rdb := backup
	if !strings.HasSuffix(backup, ".rdb") {
		dir, err := r.unpack(ctx, backup)
		if err != nil {
			return err
		}
		defer func() { _ = os.RemoveAll(dir) }()
		rdb = filepath.Join(dir, "dump.rdb")
		if !io.Exists(rdb) {
			return errors.New(r.t.Get("dump.rdb not found in backup file"))
		}
	}

	r.print(r.t.Get("|-Stopping %s service...", conf.kind))
	// 停服到重启期间不可取消
	restoreCtx := context.WithoutCancel(ctx)
	if err = systemctl.Stop(restoreCtx, conf.kind); err != nil {
		return err
	}

	// 删除旧 AOF，避免其优先于 RDB 加载
	_ = io.Remove(filepath.Join(conf.dataDir, "appendonlydir"))
	_ = io.Remove(filepath.Join(conf.dataDir, "appendonly.aof"))

	r.print(r.t.Get("|-Replacing dump.rdb..."))
	target := filepath.Join(conf.dataDir, "dump.rdb")
	if err = io.Cp(restoreCtx, rdb, target); err != nil {
		_ = systemctl.Start(restoreCtx, conf.kind)
		return err
	}
	_ = io.Chown(target, kind, kind)
	_ = io.Chmod(target, 0640)

	// 以 appendonly no 启动才会加载 RDB
	if conf.appendonly {
		if err = r.disableAppendonly(conf.confPath); err != nil {
			_ = systemctl.Start(restoreCtx, conf.kind)
			return err
		}
	}

	r.print(r.t.Get("|-Starting %s service (loading RDB)...", conf.kind))
	// Type=notify，返回时 RDB 已加载
	if err = systemctl.Start(restoreCtx, conf.kind); err != nil {
		return err
	}

	if conf.appendonly {
		r.print(r.t.Get("|-Re-enabling AOF..."))
		_, _ = shell.ExecfWithEnv(restoreCtx, conf.env, "%s -h 127.0.0.1 -p %s config set appendonly yes", conf.cli, conf.port)
		_, _ = shell.ExecfWithEnv(restoreCtx, conf.env, "%s -h 127.0.0.1 -p %s config rewrite", conf.cli, conf.port)
	}

	return nil
}

func (r *backupRepo) loadRedisLikeConf(kind string) (*redisLikeConf, error) {
	dataDir := fmt.Sprintf("%s/server/%s", app.Root, kind)
	confPath := fmt.Sprintf("%s/%s.conf", dataDir, kind)
	content, err := io.Read(confPath)
	if err != nil {
		return nil, err
	}

	port := r.redisLikeValue(content, "port")
	if port == "" {
		port = "6379"
	}
	var env []string
	if password := r.redisLikeValue(content, "requirepass"); password != "" {
		env = append(env, lo.Ternary(kind == "valkey", "VALKEYCLI_AUTH=", "REDISCLI_AUTH=")+password)
	}

	return &redisLikeConf{
		kind:       kind,
		cli:        kind + "-cli",
		env:        env,
		dataDir:    dataDir,
		confPath:   confPath,
		port:       port,
		appendonly: r.redisLikeValue(content, "appendonly") == "yes",
	}, nil
}

func (r *backupRepo) redisLikeValue(content, key string) string {
	for line := range strings.SplitSeq(content, "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		fields := strings.Fields(trimmed)
		if len(fields) >= 2 && fields[0] == key {
			return strings.Join(fields[1:], " ")
		}
	}
	return ""
}

func (r *backupRepo) disableAppendonly(confPath string) error {
	content, err := io.Read(confPath)
	if err != nil {
		return err
	}

	lines := strings.Split(content, "\n")
	found := false
	for i, line := range lines {
		trimmed := strings.TrimSpace(line)
		if strings.HasPrefix(trimmed, "#") {
			continue
		}
		if fields := strings.Fields(trimmed); len(fields) >= 1 && fields[0] == "appendonly" {
			lines[i] = "appendonly no"
			found = true
			break
		}
	}
	if !found {
		lines = append(lines, "appendonly no")
	}

	return io.Write(confPath, strings.Join(lines, "\n"), 0644)
}

// importFile 经 stdin 导入备份并打印进度
func (r *backupRepo) importFile(ctx context.Context, path, name string, env, args []string) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer func(f *os.File) { _ = f.Close() }(f)

	var total int64
	if stat, err := f.Stat(); err == nil {
		total = stat.Size()
	}

	var progress func(written, total int64, rate float64)
	if app.IsCli {
		fmt.Println(r.t.Get("|-File size: %s", tools.FormatBytes(float64(total))))
		progress = func(written, total int64, rate float64) {
			if total > 0 {
				fmt.Println(r.t.Get("|-Importing: %s / %s (%.1f%%, %s/s)",
					tools.FormatBytes(float64(written)), tools.FormatBytes(float64(total)),
					float64(written)*100/float64(total), tools.FormatBytes(rate)))
			} else {
				fmt.Println(r.t.Get("|-Importing: %s (%s/s)",
					tools.FormatBytes(float64(written)), tools.FormatBytes(rate)))
			}
		}
	}

	_, err = shell.ExecWithStdinProgress(ctx, name, args, env, f, total, 5*time.Second, progress)
	return err
}
