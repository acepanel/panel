package service

import (
	"cmp"
	"log/slog"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"syscall"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"
	"github.com/shirou/gopsutil/v4/process"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/types"
)

type ProcessService struct {
	t   *gotext.Locale
	log *slog.Logger
}

func NewProcessService(t *gotext.Locale, log *slog.Logger) *ProcessService {
	return &ProcessService{
		t:   t,
		log: log,
	}
}

func (s *ProcessService) List(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ProcessList](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if req.Order == "" {
		req.Order = "desc"
	}

	processes, err := process.Processes()
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	statuses := map[string]string{
		"R": process.Running,
		"S": process.Sleep,
		"T": process.Stop,
		"I": process.Idle,
		"Z": process.Zombie,
		"W": process.Wait,
		"L": process.Lock,
	}
	data := make([]types.ProcessData, 0, len(processes))
	for proc := range slices.Values(processes) {
		procData := s.processProcessBasic(proc)

		if req.Status != "" && procData.Status != statuses[req.Status] {
			continue
		}

		if req.Keyword != "" {
			keyword := strings.ToLower(req.Keyword)
			pidStr := strconv.FormatInt(int64(procData.PID), 10)
			nameMatch := strings.Contains(strings.ToLower(procData.Name), keyword)
			pidMatch := strings.Contains(pidStr, keyword)
			if !nameMatch && !pidMatch {
				continue
			}
		}

		data = append(data, procData)
	}

	s.sortProcesses(data, req.Sort, req.Order)

	paged, total := Paginate(r, data)

	s.log.Info(s.t.Get("process list viewed"), slog.String("type", biz.OperationTypeSystem), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("keyword", req.Keyword), slog.String("status", req.Status), slog.Uint64("page", uint64(req.Page)), slog.Uint64("limit", uint64(req.Limit)))
	Success(w, chix.M{
		"total": total,
		"items": paged,
	})
}

func (s *ProcessService) Kill(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ProcessKill](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	proc, err := process.NewProcess(req.PID)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	name, _ := proc.Name()
	username, _ := proc.Username()
	if err = proc.Kill(); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Warn(s.t.Get("process killed"), slog.String("type", biz.OperationTypeSystem), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Int("pid", int(req.PID)), slog.String("name", name), slog.String("username", username))
	Success(w, nil)
}

// Signal 向进程发送信号
func (s *ProcessService) Signal(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ProcessSignal](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	proc, err := process.NewProcess(req.PID)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	name, _ := proc.Name()
	username, _ := proc.Username()
	if err = proc.SendSignal(syscall.Signal(req.Signal)); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	level := lo.Ternary(slices.Contains([]syscall.Signal{syscall.SIGTERM, syscall.SIGKILL, syscall.SIGINT}, syscall.Signal(req.Signal)), slog.LevelWarn, slog.LevelInfo)
	s.log.Log(r.Context(), level, s.t.Get("process signal sent"), slog.String("type", biz.OperationTypeSystem), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Int("pid", int(req.PID)), slog.String("name", name), slog.String("username", username), slog.Int("signal", req.Signal))
	Success(w, nil)
}

func (s *ProcessService) Detail(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ProcessDetail](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	proc, err := process.NewProcess(req.PID)
	if err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	data := s.processProcessFull(proc)

	s.log.Info(s.t.Get("process viewed"), slog.String("type", biz.OperationTypeSystem), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.Int("pid", int(req.PID)), slog.String("name", data.Name))
	Success(w, data)
}

// processProcessBasic 采集进程的基本信息
func (s *ProcessService) processProcessBasic(proc *process.Process) types.ProcessData {
	data := types.ProcessData{
		PID: proc.Pid,
	}

	if name, err := proc.Name(); err == nil {
		data.Name = name
	} else {
		data.Name = "<UNKNOWN>"
	}

	if username, err := proc.Username(); err == nil {
		data.Username = username
	}
	data.PPID, _ = proc.Ppid()
	if status, err := proc.Status(); err == nil && len(status) > 0 {
		data.Status = status[0]
	}
	data.Background, _ = proc.Background()
	if ct, err := proc.CreateTime(); err == nil {
		data.StartTime = time.Unix(ct/1000, 0).Format(time.DateTime)
	}
	data.NumThreads, _ = proc.NumThreads()
	data.CPU, _ = proc.CPUPercent()
	if mem, err := proc.MemoryInfo(); err == nil {
		data.RSS = mem.RSS
		data.Data = mem.Data
		data.VMS = mem.VMS
		data.HWM = mem.HWM
		data.Stack = mem.Stack
		data.Locked = mem.Locked
		data.Swap = mem.Swap
	}

	return data
}

// processProcessFull 采集进程的完整信息
func (s *ProcessService) processProcessFull(proc *process.Process) types.ProcessData {
	data := s.processProcessBasic(proc)

	if ioStat, err := proc.IOCounters(); err == nil {
		data.DiskWrite = ioStat.DiskWriteBytes
		data.DiskRead = ioStat.DiskReadBytes
	}

	data.Connections, _ = proc.Connections()
	data.CmdLine, _ = proc.Cmdline()
	data.OpenFiles, _ = proc.OpenFiles()
	data.Envs, _ = proc.Environ()
	data.OpenFiles = slices.Compact(data.OpenFiles)
	data.Envs = slices.DeleteFunc(data.Envs, func(s string) bool {
		return strings.TrimSpace(s) == ""
	})

	data.Exe, _ = proc.Exe()
	data.Cwd, _ = proc.Cwd()

	return data
}

// sortProcesses 排序进程列表，PID 兜底保证翻页稳定
func (s *ProcessService) sortProcesses(data []types.ProcessData, sortBy, order string) {
	slices.SortFunc(data, func(a, b types.ProcessData) int {
		var c int
		switch sortBy {
		case "name":
			c = strings.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name))
		case "cpu":
			c = cmp.Compare(a.CPU, b.CPU)
		case "rss":
			c = cmp.Compare(a.RSS, b.RSS)
		case "start_time":
			c = strings.Compare(a.StartTime, b.StartTime)
		case "ppid":
			c = cmp.Compare(a.PPID, b.PPID)
		case "num_threads":
			c = cmp.Compare(a.NumThreads, b.NumThreads)
		}
		c = cmp.Or(c, cmp.Compare(a.PID, b.PID))
		if order == "desc" {
			return -c
		}
		return c
	})
}
