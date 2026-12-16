package data

import (
	"bufio"
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/samber/lo"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
)

// logArchivePattern 匹配轮转归档文件名
var logArchivePattern = regexp.MustCompile(`^(app|db|http)-(\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3})(?:\.\d+)?\.log$`)

// logFile 日志文件及其内日志所属的日期
type logFile struct {
	path    string
	date    string
	current bool
}

type logRepo struct {
	db *gorm.DB
}

func NewLogRepo(db *gorm.DB) biz.LogRepo {
	return &logRepo{
		db: db,
	}
}

// List 按时间倒序返回日志，空 date 表示当天
func (r *logRepo) List(logType string, limit int, date, level, keyword string) ([]biz.LogEntry, error) {
	if date == "" {
		date = time.Now().Format(time.DateOnly)
	}
	keyword = strings.ToLower(keyword)
	files, err := r.files(logType)
	if err != nil {
		return nil, err
	}

	// 同一天可能有多个轮转文件，从最新的往前读
	entries := []biz.LogEntry{}
	for i := len(files) - 1; i >= 0 && len(entries) < limit; i-- {
		if files[i].date != date {
			continue
		}
		lines, err := r.readLines(files[i].path)
		if err != nil {
			return nil, err
		}
		for j := len(lines) - 1; j >= 0 && len(entries) < limit; j-- {
			if keyword != "" && !strings.Contains(strings.ToLower(lines[j]), keyword) {
				continue
			}
			entry, err := r.parseLine(lines[j], logType)
			if err != nil || (level != "" && entry.Level != level) {
				continue
			}
			entries = append(entries, entry)
		}
	}

	if logType == biz.LogTypeApp {
		r.fillOperatorNames(entries)
	}

	return entries, nil
}

// ListDates 列出除当天外的日志日期
func (r *logRepo) ListDates(logType string) ([]string, error) {
	files, err := r.files(logType)
	if err != nil {
		return nil, err
	}

	today := time.Now().Format(time.DateOnly)
	dates := lo.Uniq(lo.FilterMap(files, func(file logFile, _ int) (string, bool) {
		return file.date, file.date != today
	}))

	sort.Sort(sort.Reverse(sort.StringSlice(dates)))

	return dates, nil
}

// Clean 清理 date 及之前的日志，当前文件只清空
func (r *logRepo) Clean(logType string, date string) error {
	files, err := r.files(logType)
	if err != nil {
		return err
	}

	for _, file := range files {
		if file.date > date {
			continue
		}
		if file.current {
			err = os.Truncate(file.path, 0)
		} else {
			err = os.Remove(file.path)
		}
		if err != nil {
			return err
		}
	}

	return nil
}

// files 按时间先后列出某类日志的归档与当前文件
func (r *logRepo) files(logType string) ([]logFile, error) {
	dir := filepath.Join(app.Root, "panel/storage/logs")
	entries, err := os.ReadDir(dir)
	if err != nil && !os.IsNotExist(err) {
		return nil, err
	}

	files := make([]logFile, 0, len(entries))
	for _, entry := range entries {
		matches := logArchivePattern.FindStringSubmatch(entry.Name())
		if matches == nil || matches[1] != logType {
			continue
		}
		end, err := time.ParseInLocation("2006-01-02T15-04-05.000", matches[2], time.Local)
		if err != nil {
			continue
		}
		// 零点轮转的归档时间戳为次日零点
		files = append(files, logFile{
			path: filepath.Join(dir, entry.Name()),
			date: end.Add(-time.Nanosecond).Format(time.DateOnly),
		})
	}

	// 当前文件按修改时间取日期
	current := filepath.Join(dir, logType+".log")
	if info, err := os.Stat(current); err == nil {
		files = append(files, logFile{path: current, date: info.ModTime().Format(time.DateOnly), current: true})
	}

	return files, nil
}

// readLines 读取文件中的非空行
func (r *logRepo) readLines(path string) ([]string, error) {
	file, err := os.Open(path)
	if err != nil {
		// 列出后可能刚被轮转清理掉
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, err
	}
	defer func(file *os.File) { _ = file.Close() }(file)

	var lines []string
	scanner := bufio.NewScanner(file)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		if line := scanner.Text(); strings.TrimSpace(line) != "" {
			lines = append(lines, line)
		}
	}

	return lines, scanner.Err()
}

func (r *logRepo) parseLine(line string, logType string) (biz.LogEntry, error) {
	var rawEntry map[string]any
	if err := json.Unmarshal([]byte(line), &rawEntry); err != nil {
		return biz.LogEntry{}, err
	}

	entry := biz.LogEntry{
		Extra: make(map[string]any),
	}

	if t, ok := rawEntry["time"].(string); ok {
		if parsed, err := time.Parse(time.RFC3339Nano, t); err == nil {
			entry.Time = parsed
		}
	}
	if level, ok := rawEntry["level"].(string); ok {
		entry.Level = level
	}
	if msg, ok := rawEntry["msg"].(string); ok {
		entry.Msg = msg
	}

	if logType == biz.LogTypeApp {
		if t, ok := rawEntry["type"].(string); ok {
			entry.Type = t
		}
		if opID, ok := rawEntry["operator_id"].(float64); ok {
			entry.OperatorID = uint(opID)
		}
	}

	excludeKeys := map[string]bool{
		"time": true, "level": true, "msg": true, "type": true, "operator_id": true,
	}
	for k, v := range rawEntry {
		if !excludeKeys[k] {
			entry.Extra[k] = v
		}
	}

	return entry, nil
}

func (r *logRepo) fillOperatorNames(entries []biz.LogEntry) {
	userIDs := make(map[uint]bool)
	for _, entry := range entries {
		if entry.OperatorID > 0 {
			userIDs[entry.OperatorID] = true
		}
	}

	if len(userIDs) == 0 {
		return
	}

	ids := lo.Keys(userIDs)

	var users []biz.User
	r.db.Select("id", "username").Where("id IN ?", ids).Find(&users)

	userMap := lo.SliceToMap(users, func(user biz.User) (uint, string) {
		return user.ID, user.Username
	})

	for i := range entries {
		if entries[i].OperatorID > 0 {
			if username, ok := userMap[entries[i].OperatorID]; ok {
				entries[i].OperatorName = username
			}
		}
	}
}
