package service

import (
	"bytes"
	"cmp"
	"context"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	stdio "io"
	"log/slog"
	"net/http"
	"net/url"
	stdos "os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/libtnb/utils/file"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/charset"
	"github.com/acepanel/panel/v3/pkg/chattr"
	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/os"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/tools"
)

// chunkMapHeader 位图头部长度，存放分块大小
const chunkMapHeader = 8

type FileService struct {
	t             *gotext.Locale
	log           *slog.Logger
	taskRepo      *biz.TaskUsecase
	containerRepo *biz.ContainerUsecase
	tamperRepo    *biz.TamperUsecase
	settingRepo   *biz.SettingUsecase
}

func NewFileService(
	containerUsecase *biz.ContainerUsecase,
	settingUsecase *biz.SettingUsecase,
	tamperUsecase *biz.TamperUsecase,
	taskUsecase *biz.TaskUsecase,
	t *gotext.Locale,
	log *slog.Logger,
) *FileService {
	return &FileService{
		t:             t,
		log:           log,
		taskRepo:      taskUsecase,
		containerRepo: containerUsecase,
		tamperRepo:    tamperUsecase,
		settingRepo:   settingUsecase,
	}
}

func (s *FileService) Create(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileCreate](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if io.Exists(req.Path) {
		Error(w, http.StatusForbidden, s.t.Get("target path %s already exists", req.Path))
		return
	}

	if !req.Dir {
		if err = io.WriteNew(req.Path, "", 0644); err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	} else {
		if err = s.mkdirAll(req.Path); err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	}

	s.setPermission(req.Path, 0755, "www", "www")
	s.log.Info(s.t.Get("file created"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path), slog.Bool("dir", req.Dir))
	Success(w, nil)
}

func (s *FileService) Content(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileContent](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	fileInfo, err := stdos.Stat(req.Path)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if fileInfo.IsDir() {
		Error(w, http.StatusInternalServerError, s.t.Get("target is a directory"))
		return
	}
	if fileInfo.Size() > 10*1024*1024 {
		Error(w, http.StatusInternalServerError, s.t.Get("file is too large, please download it to view"))
		return
	}

	content, err := stdos.ReadFile(req.Path)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	mime, err := file.MimeType(req.Path)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if req.Encoding == charset.Auto {
		req.Encoding = charset.Detect(content)
	}
	if content, err = charset.Decode(content, req.Encoding); err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	s.log.Info(s.t.Get("file content viewed"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path))
	Success(w, chix.M{
		"mime":     mime,
		"encoding": req.Encoding,
		"content":  base64.StdEncoding.EncodeToString(content),
	})
}

// Tail 从末尾反向分页读取文件、服务或容器日志
func (s *FileService) Tail(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileTail](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	if req.Limit <= 0 {
		req.Limit = 500
	}
	if req.Limit > 5000 {
		req.Limit = 5000
	}
	// 回溯深度上限，更早的内容需下载原始日志
	req.Offset = min(max(req.Offset, 0), 10000)

	if req.Path == "" && req.Service == "" && req.Container == "" {
		Error(w, http.StatusUnprocessableEntity, s.t.Get("path, service or container is required"))
		return
	}

	if req.Service != "" {
		s.tailService(r.Context(), w, req)
		return
	}

	if req.Container != "" {
		s.tailContainer(r.Context(), w, req)
		return
	}

	f, err := stdos.Open(req.Path)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	defer func(f *stdos.File) { _ = f.Close() }(f)

	stat, err := f.Stat()
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	// 仅首屏记录操作日志
	if req.Offset == 0 {
		s.log.Info(s.t.Get("file log viewed"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path))
	}
	size := stat.Size()
	if size == 0 {
		Success(w, chix.M{"lines": []string{}, "has_more": false, "size": size})
		return
	}
	// 以首屏的文件大小为锚点，新写入的行不影响翻页偏移
	anchor := size
	if req.Size > 0 {
		anchor = min(req.Size, size)
	}

	// 多读 1 行用于丢弃不完整的首行
	const maxScan = int64(64 << 20)
	needLines := req.Offset + req.Limit + 1
	readSize := min(int64(needLines)*256, maxScan)
	pos := anchor
	chunks := make([][]byte, 0, 4)
	newlineCount := 0
	for pos > 0 && newlineCount < needLines && anchor-pos < maxScan {
		readSize = min(readSize, pos)
		pos -= readSize
		buf := make([]byte, readSize)
		if _, rerr := f.ReadAt(buf, pos); rerr != nil && rerr != stdio.EOF {
			Error(w, http.StatusInternalServerError, "%v", rerr)
			return
		}
		newlineCount += bytes.Count(buf, []byte{'\n'})
		chunks = append(chunks, buf)
	}
	slices.Reverse(chunks)
	data := bytes.Join(chunks, nil)

	// 按字节切分，只把返回的那一页转成 string
	all := bytes.Split(bytes.TrimRight(data, "\n"), []byte{'\n'})
	totalLoaded := len(all)

	// pos > 0 时首行可能不完整，需丢弃
	startBoundary := 0
	if pos > 0 {
		startBoundary = 1
	}

	endIdx := totalLoaded - req.Offset
	startIdx := max(endIdx-req.Limit, startBoundary)
	if endIdx < startIdx {
		endIdx = startIdx
	}
	if endIdx > totalLoaded {
		endIdx = totalLoaded
	}

	hasMore := pos > 0 || startIdx > startBoundary

	result := make([]string, 0, max(endIdx-startIdx, 0))
	for _, line := range all[startIdx:endIdx] {
		result = append(result, string(line))
	}

	Success(w, chix.M{
		"lines":    result,
		"has_more": hasMore,
		"size":     size,
	})
}

// Truncate 清空文件内容，保留文件本身
func (s *FileService) Truncate(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FilePath](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = io.Save(req.Path, ""); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Warn(s.t.Get("file truncated"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path))
	Success(w, nil)
}

func (s *FileService) Save(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileSave](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	content, err := charset.Encode([]byte(req.Content), req.Encoding)
	if err != nil {
		if unsupported, ok := errors.AsType[*charset.UnsupportedRuneError](err); ok {
			Error(w, http.StatusUnprocessableEntity, s.t.Get("character %s on line %d cannot be saved as %s", strconv.QuoteRune(unsupported.Rune), unsupported.Line, req.Encoding))
			return
		}
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if s.tamperRepo.Unlock(req.Path) {
		defer s.tamperRepo.Relock(req.Path)
	}

	if err = io.Save(req.Path, string(content)); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("file saved"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path), slog.String("encoding", req.Encoding))
	Success(w, nil)
}

func (s *FileService) Delete(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FilePath](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if protectedPath(req.Path) {
		Error(w, http.StatusForbidden, s.t.Get("please don't do this"))
		return
	}

	unlocked := s.tamperRepo.Unlock(req.Path)
	if err = io.Remove(req.Path); err != nil {
		if unlocked {
			s.tamperRepo.Relock(req.Path)
		}
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Warn(s.t.Get("file deleted"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path))
	Success(w, nil)
}

func (s *FileService) Upload(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileUpload](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}
	if io.Exists(req.Path) && !req.Force {
		Error(w, http.StatusForbidden, s.t.Get("target path %s already exists", req.Path))
		return
	}

	dir := filepath.Dir(req.Path)
	if err = s.mkdirAll(dir); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("create directory error: %v", err))
		return
	}

	// 先写临时文件再 rename，失败不留半截文件
	tmp, err := stdos.CreateTemp(dir, "."+filepath.Base(req.Path)+".*.part")
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("open file error: %v", err))
		return
	}
	defer func() {
		_ = tmp.Close()
		_ = stdos.Remove(tmp.Name())
	}()

	src, err := req.File.Open()
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("upload file error: %v", err))
		return
	}
	_, err = stdio.Copy(tmp, src)
	_ = src.Close()
	_ = tmp.Close()
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("write file error: %v", err))
		return
	}
	if err = s.replaceFile(tmp.Name(), req.Path); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("write file error: %v", err))
		return
	}

	s.log.Info(s.t.Get("file uploaded"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path), slog.Int64("size", req.File.Size), slog.Bool("force", req.Force))
	Success(w, nil)
}

func (s *FileService) Exist(w http.ResponseWriter, r *http.Request) {
	binder := chix.NewBind(r)
	defer binder.Release()

	var paths []string
	if err := binder.Body(&paths); err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	var results []bool
	for item := range slices.Values(paths) {
		results = append(results, io.Exists(item))
	}

	Success(w, results)
}

func (s *FileService) Move(w http.ResponseWriter, r *http.Request) {
	s.transfer(w, r, s.moveItem, s.t.Get("file moved"))
}

func (s *FileService) Copy(w http.ResponseWriter, r *http.Request) {
	s.transfer(w, r, io.Cp, s.t.Get("file copied"))
}

func (s *FileService) Download(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FilePath](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	info, err := stdos.Stat(req.Path)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	if info.IsDir() {
		Error(w, http.StatusInternalServerError, s.t.Get("can't download a directory"))
		return
	}

	s.log.Info(s.t.Get("file downloaded"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path))
	render := chix.NewRender(w, r)
	defer render.Release()
	render.Download(req.Path, info.Name())
}

func (s *FileService) RemoteDownload(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileRemoteDownload](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	task := new(biz.Task)
	task.Key = "download:" + req.Path
	task.Name = s.t.Get("Download remote file %v", filepath.Base(req.Path))
	task.Status = biz.TaskStatusWaiting
	dir := filepath.Dir(req.Path)
	download := fmt.Sprintf(`aria2c --no-conf -n -c --file-allocation=none --allow-overwrite=true --auto-file-renaming=false --check-certificate=false --retry-wait=5 --max-tries=5 -x 16 -s 16 -k 1M -d %s -o %s %s`, shell.Quote(dir), shell.Quote(filepath.Base(req.Path)), shell.Quote(req.URL))
	task.Shell = io.AsOwner(dir, download, false) + " && " + s.wwwShell(req.Path, false)
	task.CancelShell = io.AsOwner(dir, fmt.Sprintf("rm -f %s %s", shell.Quote(req.Path), shell.Quote(req.Path+".aria2")), false)

	if err = s.taskRepo.Push(task); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	// query 与 userinfo 可能含令牌，不入日志
	downloadURL := ""
	if u, err := url.Parse(req.URL); err == nil {
		u.User, u.RawQuery = nil, ""
		downloadURL = u.String()
	}
	s.log.Info(s.t.Get("remote download task created"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path), slog.String("url", downloadURL), slog.Uint64("task_id", uint64(task.ID)))
	Success(w, task)
}

func (s *FileService) Info(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FilePath](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	info, err := stdos.Stat(req.Path)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	Success(w, s.formatEntry(io.NewEntry(req.Path, info), newOwnerNames()))
}

func (s *FileService) Size(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FilePath](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	info, err := stdos.Stat(req.Path)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	size := info.Size()
	if info.IsDir() {
		if size, err = io.Size(r.Context(), req.Path); err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	}

	Success(w, tools.FormatBytes(float64(size)))
}

func (s *FileService) Permission(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FilePermission](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	mode, err := strconv.ParseUint(req.Mode, 8, 32)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	if req.Recursive {
		if err = io.ChmodR(r.Context(), req.Path, stdos.FileMode(mode)); err == nil {
			err = io.ChownR(r.Context(), req.Path, req.Owner, req.Group)
		}
	} else if err = io.Chmod(req.Path, stdos.FileMode(mode)); err == nil {
		err = io.Chown(req.Path, req.Owner, req.Group)
	}
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("file permission updated"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path), slog.String("mode", req.Mode), slog.String("owner", req.Owner), slog.String("group", req.Group), slog.Bool("recursive", req.Recursive))
	Success(w, nil)
}

func (s *FileService) Compress(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileCompress](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	cmd, err := io.CompressShell(req.Dir, req.Paths, req.File, true)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	task := new(biz.Task)
	task.Key = "compress:" + req.File
	task.Name = s.t.Get("Compress %v", filepath.Base(req.File))
	task.Status = biz.TaskStatusWaiting
	dir := filepath.Dir(req.File)
	task.Shell = io.AsOwner(dir, cmd, false) + " && " + s.wwwShell(req.File, false)
	task.CancelShell = io.AsOwner(dir, "rm -f "+shell.Quote(req.File), false)

	if err = s.taskRepo.Push(task); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("file compress task created"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("file", req.File), slog.String("dir", req.Dir), slog.Any("paths", req.Paths), slog.Uint64("task_id", uint64(task.ID)))
	Success(w, task)
}

func (s *FileService) UnCompress(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileUnCompress](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	cmd, err := io.UnCompressShell(req.File, req.Path, true)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	task := new(biz.Task)
	task.Key = fmt.Sprintf("uncompress:%s:%s", req.File, req.Path)
	task.Name = s.t.Get("Uncompress %v", filepath.Base(req.File))
	task.Status = biz.TaskStatusWaiting
	task.Shell = io.AsOwner(req.Path, cmd, true)
	if strings.EqualFold(filepath.Ext(req.File), ".zip") {
		task.Shell += fmt.Sprintf(" && acepanel file fix-zip-names %s %s", shell.Quote(req.File), shell.Quote(req.Path))
	}
	if req.SetPermission {
		task.Shell += " && " + s.wwwShell(req.Path, true)
	}

	if err = s.taskRepo.Push(task); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("file uncompress task created"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("file", req.File), slog.String("path", req.Path), slog.Bool("set_permission", req.SetPermission), slog.Uint64("task_id", uint64(task.ID)))
	Success(w, task)
}

func (s *FileService) List(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.FileList](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	var entries []io.Entry
	if req.Keyword != "" {
		entries, err = io.Search(r.Context(), req.Path, req.Keyword, req.Sub)
		if err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	} else {
		list, err := stdos.ReadDir(req.Path)
		if err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		entries = lo.FilterMap(list, func(d stdos.DirEntry, _ int) (io.Entry, bool) {
			info, err := d.Info()
			if err != nil {
				return io.Entry{}, false
			}
			return io.NewEntry(filepath.Join(req.Path, d.Name()), info), true
		})
	}

	if req.ExcludeHidden {
		entries = lo.Reject(entries, func(e io.Entry, _ int) bool { return strings.HasPrefix(e.Info.Name(), ".") })
	}

	sortKey := req.Sort
	sortDesc := false
	if strings.HasPrefix(sortKey, "-") {
		sortDesc = true
		sortKey = strings.TrimPrefix(sortKey, "-")
	}

	slices.SortFunc(entries, func(a, b io.Entry) int {
		if a.Dir != b.Dir {
			return lo.Ternary(a.Dir, -1, 1)
		}

		var order int
		switch sortKey {
		case "size":
			if !a.Dir {
				order = cmp.Compare(a.Info.Size(), b.Info.Size())
			}
		case "modify":
			order = a.Info.ModTime().Compare(b.Info.ModTime())
		}
		order = cmp.Or(order, strings.Compare(strings.ToLower(a.Info.Name()), strings.ToLower(b.Info.Name())))

		if sortDesc {
			order = -order
		}
		return order
	})

	paged, total := Paginate(r, entries)
	owners := newOwnerNames()
	items := make([]any, 0, len(paged))
	for _, e := range paged {
		item := s.formatEntry(e, owners)
		// 目录大小由用户手动计算
		if e.Dir {
			item["size"] = ""
		}
		items = append(items, item)
	}

	s.log.Info(s.t.Get("file list viewed"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path), slog.String("keyword", req.Keyword))
	Success(w, chix.M{
		"total": total,
		"items": items,
	})
}

// ChunkUploadStart 开始分块上传并返回已传分块
func (s *FileService) ChunkUploadStart(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ChunkUploadStart](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	targetPath := filepath.Join(req.Path, req.FileName)
	if io.Exists(targetPath) && !req.Force {
		Error(w, http.StatusForbidden, s.t.Get("target path %s already exists", targetPath))
		return
	}
	if err = s.mkdirAll(req.Path); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("create directory error: %v", err))
		return
	}

	// 分块数或分块大小不一致时从头开始
	part, mapPath := s.chunkTempPaths(req.Path, req.FileName, req.FileHash)
	content, _ := io.ReadNoFollow(mapPath)
	bitmap := []byte(content)
	//nolint:gosec
	if len(bitmap) != chunkMapHeader+req.ChunkCount ||
		binary.LittleEndian.Uint64(bitmap) != uint64(req.ChunkSize) {
		bitmap = make([]byte, chunkMapHeader+req.ChunkCount)
		binary.LittleEndian.PutUint64(bitmap, uint64(req.ChunkSize)) //nolint:gosec
		if err = io.WriteNoFollow(mapPath, string(bitmap), 0644); err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("save chunk error: %v", err))
			return
		}
		_ = stdos.Remove(part)
	}

	uploadedChunks := make([]int, 0)
	for i, done := range bitmap[chunkMapHeader:] {
		if done == 1 {
			uploadedChunks = append(uploadedChunks, i)
		}
	}

	Success(w, chix.M{
		"uploaded_chunks": uploadedChunks,
	})
}

// ChunkUploadChunk 把分块写入数据文件的对应偏移
func (s *FileService) ChunkUploadChunk(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ChunkUpload](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	part, mapPath := s.chunkTempPaths(req.Path, req.FileName, req.FileHash)
	content, err := io.ReadNoFollow(mapPath)
	bitmap := []byte(content)
	if err != nil || len(bitmap) <= chunkMapHeader || binary.LittleEndian.Uint64(bitmap) == 0 {
		Error(w, http.StatusBadRequest, s.t.Get("chunk upload not started"))
		return
	}
	chunkCount := len(bitmap) - chunkMapHeader
	chunkSize := int64(binary.LittleEndian.Uint64(bitmap)) //nolint:gosec
	if req.ChunkIndex >= chunkCount {
		Error(w, http.StatusBadRequest, s.t.Get("chunk index out of range"))
		return
	}

	src, err := req.File.Open()
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("open upload file error: %v", err))
		return
	}
	defer func() { _ = src.Close() }()

	file, err := stdos.OpenFile(part, stdos.O_WRONLY|stdos.O_CREATE|syscall.O_NOFOLLOW, 0644)
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("save chunk error: %v", err))
		return
	}
	defer func() { _ = file.Close() }()

	// LimitReader 保证不写出本块范围
	hasher := sha256.New()
	writer := stdio.MultiWriter(stdio.NewOffsetWriter(file, int64(req.ChunkIndex)*chunkSize), hasher)
	n, err := stdio.Copy(writer, stdio.LimitReader(src, chunkSize))
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("save chunk error: %v", err))
		return
	}

	// 非末块须为整块，任何块都不能超出分块大小
	extra := make([]byte, 1)
	if m, _ := src.Read(extra); m > 0 || n == 0 || (req.ChunkIndex < chunkCount-1 && n != chunkSize) {
		Error(w, http.StatusBadRequest, s.t.Get("chunk size mismatch"))
		return
	}
	if req.ChunkHash != "" && !strings.EqualFold(hex.EncodeToString(hasher.Sum(nil)), req.ChunkHash) {
		Error(w, http.StatusBadRequest, s.t.Get("chunk hash mismatch"))
		return
	}

	// 各分块写不同字节，无需加锁
	mapFile, err := stdos.OpenFile(mapPath, stdos.O_WRONLY|syscall.O_NOFOLLOW, 0644)
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("save chunk error: %v", err))
		return
	}
	defer func() { _ = mapFile.Close() }()
	if _, err = mapFile.WriteAt([]byte{1}, int64(chunkMapHeader+req.ChunkIndex)); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("save chunk error: %v", err))
		return
	}

	Success(w, chix.M{
		"chunk_index": req.ChunkIndex,
	})
}

// ChunkUploadFinish 校验分块完整后生成目标文件
func (s *FileService) ChunkUploadFinish(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ChunkUploadFinish](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	part, mapPath := s.chunkTempPaths(req.Path, req.FileName, req.FileHash)
	bitmap, err := io.ReadNoFollow(mapPath)
	if err != nil || len(bitmap) != chunkMapHeader+req.ChunkCount {
		Error(w, http.StatusBadRequest, s.t.Get("chunk upload not started or chunk count mismatch"))
		return
	}
	for i, done := range []byte(bitmap[chunkMapHeader:]) {
		if done != 1 {
			Error(w, http.StatusBadRequest, s.t.Get("chunk %d is missing", i))
			return
		}
	}

	targetPath := filepath.Join(req.Path, req.FileName)
	if io.Exists(targetPath) && !req.Force {
		Error(w, http.StatusForbidden, s.t.Get("target path %s already exists", targetPath))
		return
	}
	if err = s.replaceFile(part, targetPath); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("write file error: %v", err))
		return
	}
	_ = stdos.Remove(mapPath)

	s.log.Info(s.t.Get("file uploaded"), slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", targetPath), slog.String("file_hash", req.FileHash), slog.Int("chunk_count", req.ChunkCount), slog.Bool("force", req.Force))
	Success(w, chix.M{
		"path": targetPath,
	})
}

// ChunkUploadCancel 取消分块上传，删除临时文件
func (s *FileService) ChunkUploadCancel(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ChunkUploadFile](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	part, mapPath := s.chunkTempPaths(req.Path, req.FileName, req.FileHash)
	_ = stdos.Remove(part)
	_ = stdos.Remove(mapPath)

	Success(w, nil)
}

// mkdirAll 逐级创建目录，新建的各级归 www 所有
func (s *FileService) mkdirAll(path string) error {
	var created []string
	for dir := filepath.Clean(path); !io.Exists(dir); dir = filepath.Dir(dir) {
		created = append(created, dir)
	}
	if err := stdos.MkdirAll(path, 0755); err != nil {
		return err
	}
	for _, dir := range created {
		s.setPermission(dir, 0755, "www", "www")
	}
	return nil
}

func (s *FileService) setPermission(path string, mode stdos.FileMode, owner, group string) {
	_ = io.Lchmod(path, mode)
	_ = io.Chown(path, owner, group)
}

// journalMessage 兼容字节数组形式的 MESSAGE
type journalMessage struct {
	Text string
}

func (m *journalMessage) UnmarshalJSON(data []byte) error {
	if data[0] == '"' {
		return json.Unmarshal(data, &m.Text)
	}
	var b []byte
	if err := json.Unmarshal(data, &b); err != nil {
		return err
	}
	m.Text = string(b)
	return nil
}

// tailService 反向分页读取 systemd 服务日志
func (s *FileService) tailService(ctx context.Context, w http.ResponseWriter, req *request.FileTail) {
	// 倒序时 --after-cursor 取游标之前的条目
	cmd := fmt.Sprintf("journalctl --no-pager --all -o json --output-fields=MESSAGE,_HOSTNAME,SYSLOG_IDENTIFIER,_COMM,_PID -u %s -r -n %d", req.Service, req.Limit)
	if req.Cursor != "" {
		cmd += fmt.Sprintf(" --after-cursor %q", req.Cursor)
	}
	out, err := shell.Exec(ctx, cmd)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	type entry struct {
		Cursor    string         `json:"__CURSOR"`
		Timestamp string         `json:"__REALTIME_TIMESTAMP"`
		Hostname  string         `json:"_HOSTNAME"`
		Ident     string         `json:"SYSLOG_IDENTIFIER"`
		Comm      string         `json:"_COMM"`
		PID       string         `json:"_PID"`
		Message   journalMessage `json:"MESSAGE"`
	}

	// 清空日志只记录时刻，早于它的条目不返回
	cleared, _ := s.settingRepo.Get(biz.SettingKeyServiceLogCleared + ":" + biz.SettingKey(req.Service))
	clearedAt, _ := strconv.ParseInt(cleared, 10, 64)

	entries := make([]entry, 0, req.Limit)
	for line := range strings.Lines(out) {
		var e entry
		if json.Unmarshal([]byte(line), &e) != nil {
			continue
		}
		if at, _ := strconv.ParseInt(e.Timestamp, 10, 64); at < clearedAt {
			continue
		}
		entries = append(entries, e)
	}
	slices.Reverse(entries)

	lines := make([]string, 0, len(entries))
	for _, e := range entries {
		lines = append(lines, s.formatJournalLines(e.Timestamp, e.Hostname, e.Ident, e.Comm, e.PID, e.Message.Text)...)
	}

	// next_cursor 取本页最早一条的 cursor
	nextCursor := ""
	if len(entries) > 0 {
		nextCursor = entries[0].Cursor
	}
	hasMore := len(entries) >= req.Limit

	if req.Cursor == "" {
		s.log.Info(s.t.Get("service log viewed"), slog.String("type", biz.OperationTypeSystem), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("service", req.Service))
	}
	Success(w, chix.M{
		"lines":       lines,
		"has_more":    hasMore,
		"next_cursor": nextCursor,
		"size":        0,
	})
}

// formatJournalLines 按 syslog 风格拼装日志行
func (s *FileService) formatJournalLines(ts, hostname, ident, comm, pid, message string) []string {
	var sb strings.Builder
	if us, err := strconv.ParseInt(ts, 10, 64); err == nil {
		sb.WriteString(time.Unix(0, us*int64(time.Microsecond)).Format("Jan 02 15:04:05"))
		sb.WriteByte(' ')
	}
	if hostname != "" {
		sb.WriteString(hostname)
		sb.WriteByte(' ')
	}
	if ident == "" {
		ident = comm
	}
	if ident != "" {
		sb.WriteString(ident)
		if pid != "" {
			sb.WriteByte('[')
			sb.WriteString(pid)
			sb.WriteByte(']')
		}
		sb.WriteString(": ")
	}
	indent := strings.Repeat(" ", sb.Len())
	lines := strings.Split(strings.TrimSuffix(message, "\n"), "\n")
	lines[0] = sb.String() + lines[0]
	for i := 1; i < len(lines); i++ {
		lines[i] = indent + lines[i]
	}
	return lines
}

// tailContainer 反向读取容器末尾日志
func (s *FileService) tailContainer(ctx context.Context, w http.ResponseWriter, req *request.FileTail) {
	// 只能整段拉取，回溯深度已由 Tail 限制
	total := req.Offset + req.Limit
	out, err := s.containerRepo.Logs(ctx, req.Container, total)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}
	var all []string
	if out = strings.TrimRight(out, "\n"); out != "" {
		all = strings.Split(out, "\n")
	}
	totalLoaded := len(all)
	endIdx := totalLoaded - req.Offset
	startIdx := max(endIdx-req.Limit, 0)
	if endIdx < startIdx {
		endIdx = startIdx
	}
	if endIdx > totalLoaded {
		endIdx = totalLoaded
	}
	result := []string{}
	if startIdx < endIdx {
		result = all[startIdx:endIdx]
	}
	hasMore := totalLoaded >= total
	if req.Offset == 0 {
		s.log.Info(s.t.Get("container log viewed"), slog.String("type", biz.OperationTypeContainer), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("container", req.Container))
	}
	Success(w, chix.M{
		"lines":    result,
		"has_more": hasMore,
		"size":     0,
	})
}

// replaceFile 以 rename 原子替换目标文件，可覆盖运行中的二进制
func (s *FileService) replaceFile(tmp, target string) error {
	if io.Exists(target) && s.tamperRepo.Unlock(target) {
		defer s.tamperRepo.Relock(target)
	}
	if err := stdos.Rename(tmp, target); err != nil {
		return err
	}
	s.setPermission(target, 0755, "www", "www")
	return nil
}

// transfer 逐项执行移动或复制
func (s *FileService) transfer(w http.ResponseWriter, r *http.Request, do func(ctx context.Context, source, target string) error, msg string) {
	binder := chix.NewBind(r)
	defer binder.Release()

	var req []request.FileControl
	if err := binder.Body(&req); err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	ctx := r.Context()
	for item := range slices.Values(req) {
		if item.Source == item.Target {
			continue
		}

		if io.Exists(item.Target) && !item.Force {
			continue
		}

		if io.IsDir(item.Source) && strings.HasPrefix(item.Target, item.Source+"/") {
			Error(w, http.StatusForbidden, s.t.Get("please don't do this"))
			return
		}

		if err := do(ctx, item.Source, item.Target); err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
		s.log.Info(msg, slog.String("type", biz.OperationTypeFile), slog.Uint64("operator_id", biz.OperatorID(ctx)), slog.String("source", item.Source), slog.String("target", item.Target), slog.Bool("force", item.Force))
	}

	Success(w, nil)
}

// moveItem 移动文件并按最终位置重新登记防篡改保护
func (s *FileService) moveItem(ctx context.Context, source, target string) (err error) {
	if s.tamperRepo.Unlock(source) {
		defer func() {
			if err != nil {
				s.tamperRepo.Relock(source)
			} else {
				s.tamperRepo.Relock(target)
			}
		}()
	}

	return io.Mv(ctx, source, target)
}

func (s *FileService) wwwShell(path string, recursive bool) string {
	return fmt.Sprintf("{ acepanel file own-www %s%s; true; }", lo.Ternary(recursive, "-r ", ""), shell.Quote(path))
}

func (s *FileService) formatEntry(entry io.Entry, owners *ownerNames) map[string]any {
	path, info := entry.Path, entry.Info
	// Linux 下 Sys() 必定是 *syscall.Stat_t
	stat, ok := info.Sys().(*syscall.Stat_t)
	if !ok {
		stat = &syscall.Stat_t{}
	}
	// 没有写端的 FIFO 会让 open 永久阻塞
	immutable := false
	if info.Mode().IsRegular() || info.IsDir() {
		if f, err := stdos.OpenFile(path, stdos.O_RDONLY, 0); err == nil {
			immutable, _ = chattr.IsAttr(f, chattr.FS_IMMUTABLE_FL)
			_ = f.Close()
		}
	}

	return map[string]any{
		"name":      info.Name(),
		"full":      path,
		"size":      tools.FormatBytes(float64(info.Size())),
		"mode_str":  info.Mode().String(),
		"mode":      fmt.Sprintf("%04o", stat.Mode&0o7777),
		"owner":     s.memoName(owners.users, stat.Uid, os.GetUser),
		"group":     s.memoName(owners.groups, stat.Gid, os.GetGroup),
		"uid":       stat.Uid,
		"gid":       stat.Gid,
		"hidden":    strings.HasPrefix(info.Name(), "."),
		"symlink":   info.Mode()&stdos.ModeSymlink != 0,
		"link":      s.readlink(path),
		"dir":       entry.Dir,
		"modify":    info.ModTime().Format(time.DateTime),
		"immutable": immutable,
	}
}

func (s *FileService) memoName(names map[uint32]string, id uint32, lookup func(uint32) string) string {
	name, ok := names[id]
	if !ok {
		name = lookup(id)
		names[id] = name
	}
	return name
}

func (s *FileService) readlink(path string) string {
	link, _ := stdos.Readlink(path)
	return link
}

// chunkTempPaths 返回分块数据文件和位图文件路径
func (s *FileService) chunkTempPaths(dir, fileName, fileHash string) (string, string) {
	part := filepath.Join(dir, fmt.Sprintf(".%s.%s.part", fileName, fileHash[:16]))
	return part, part + ".map"
}

// ownerNames 缓存单次请求的 uid、gid 名字
type ownerNames struct {
	users, groups map[uint32]string
}

func newOwnerNames() *ownerNames {
	return &ownerNames{users: make(map[uint32]string), groups: make(map[uint32]string)}
}

// protectedPath 判断路径是否为面板目录或其祖先
func protectedPath(path string) bool {
	path = filepath.Clean(path)
	for _, p := range []string{app.Root, filepath.Join(app.Root, "server"), filepath.Join(app.Root, "panel")} {
		if p == path || strings.HasPrefix(p, strings.TrimSuffix(path, "/")+"/") {
			return true
		}
	}
	return false
}
