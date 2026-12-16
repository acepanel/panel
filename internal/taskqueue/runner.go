package taskqueue

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/leonelquinteros/gotext"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/shell"
)

// Notifier 发送事件通知
type Notifier interface {
	SendEvent(event biz.NotifyEvent, subject, body string)
}

type Runner struct {
	db       *gorm.DB
	log      *slog.Logger
	notifier Notifier
	t        *gotext.Locale
	notify   chan struct{}

	wg sync.WaitGroup

	mu            sync.Mutex
	currentID     uint
	currentCancel context.CancelFunc
}

func NewRunner(db *gorm.DB, log *slog.Logger, notifier Notifier, t *gotext.Locale) *Runner {
	return &Runner{
		db:       db,
		log:      log,
		notifier: notifier,
		t:        t,
		notify:   make(chan struct{}, 1),
	}
}

// Notify 非阻塞地通知有新任务
func (r *Runner) Notify() {
	select {
	case r.notify <- struct{}{}:
	default:
	}
}

// Cancel 取消正在运行的任务，返回是否命中
func (r *Runner) Cancel(id uint) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.currentID != id || r.currentCancel == nil {
		return false
	}
	r.currentCancel()
	return true
}

func (r *Runner) Run(ctx context.Context) {
	r.wg.Go(func() {
		r.clearZombie()

		// 处理积压的 waiting 任务
		r.Notify()

		ticker := time.NewTicker(2 * time.Second)
		defer ticker.Stop()

		for {
			select {
			case <-ctx.Done():
				return
			case <-r.notify:
				r.drain(ctx)
			case <-ticker.C:
				r.drain(ctx)
			}
		}
	})
}

// Wait 等待运行协程收尾，ctx 到期时放弃
func (r *Runner) Wait(ctx context.Context) {
	done := make(chan struct{})
	go func() {
		r.wg.Wait()
		close(done)
	}()

	select {
	case <-done:
	case <-ctx.Done():
	}
}

// clearZombie 将残留的 running 任务标为失败
func (r *Runner) clearZombie() {
	if err := r.db.Model(&biz.Task{}).Where("status = ?", biz.TaskStatusRunning).Update("status", biz.TaskStatusFailed).Error; err != nil {
		r.log.Error(r.t.Get("failed to clear zombie tasks"), slog.Any("err", err))
	}
}

// drain 处理 waiting 任务直到队列为空
func (r *Runner) drain(ctx context.Context) {
	for {
		select {
		case <-ctx.Done():
			return
		default:
		}
		if !r.processNext(ctx) {
			return
		}
	}
}

// processNext 执行下一条任务，返回是否继续
func (r *Runner) processNext(ctx context.Context) bool {
	task := new(biz.Task)
	if err := r.db.Where("status = ?", biz.TaskStatusWaiting).Order("id asc").First(task).Error; err != nil {
		return false
	}

	return r.execute(ctx, task)
}

// execute 执行单个任务，返回是否继续
func (r *Runner) execute(ctx context.Context, task *biz.Task) bool {
	// 先登记再抢占，running 任务才能被 Cancel 命中
	taskCtx, cancel := context.WithCancel(ctx)
	r.mu.Lock()
	r.currentID, r.currentCancel = task.ID, cancel
	r.mu.Unlock()
	defer func() {
		r.mu.Lock()
		r.currentID, r.currentCancel = 0, nil
		r.mu.Unlock()
		cancel()
	}()

	logDir := filepath.Join(app.Root, "panel/storage/logs/task")
	_ = os.MkdirAll(logDir, 0o700)
	logFile := filepath.Join(logDir, fmt.Sprintf("%d.log", task.ID))

	// 原子抢占，状态与日志路径需同时写入
	result := r.db.Model(task).Where("status = ?", biz.TaskStatusWaiting).Updates(map[string]any{"status": biz.TaskStatusRunning, "log": logFile})
	if result.Error != nil {
		r.log.Error(r.t.Get("failed to update task status to running"), slog.Any("task_id", task.ID), slog.Any("err", result.Error))
		// 任务仍为 waiting，留给下个 tick 避免空转
		return false
	}
	if result.RowsAffected == 0 {
		return true
	}

	go r.watch(taskCtx, cancel, task.ID)

	if err := shell.ExecWithLog(taskCtx, task.Shell, logFile); err != nil {
		// 停机时命令可能先于 ctx 取消被杀，宽限期内视为取消
		status := biz.TaskStatusFailed
		select {
		case <-taskCtx.Done():
			status = biz.TaskStatusCanceled
			r.runCancelShell(ctx, task, logFile)
		case <-time.After(200 * time.Millisecond):
		}
		r.log.Warn(r.t.Get("background task did not finish"), slog.Any("task_id", task.ID), slog.Any("status", status), slog.Any("err", err))
		_ = r.db.Model(task).Update("status", status).Error

		if status == biz.TaskStatusFailed {
			r.notifier.SendEvent(biz.NotifyEventTaskFailed, r.t.Get("[AcePanel] Background Task Failed"), biz.NotifyBody(r.t.Get("background task failed"), [][2]string{
				{r.t.Get("Task"), task.Name},
				{r.t.Get("Log"), logFile},
				{r.t.Get("Error"), err.Error()},
				{r.t.Get("Time"), time.Now().Format(time.DateTime)},
			}))
		}
		return true
	}

	if err := r.db.Model(task).Update("status", biz.TaskStatusSuccess).Error; err != nil {
		r.log.Error(r.t.Get("failed to update task status to success"), slog.Any("task_id", task.ID), slog.Any("err", err))
	}
	return true
}

// watch 任务状态被外部修改时取消任务
func (r *Runner) watch(ctx context.Context, cancel context.CancelFunc, id uint) {
	ticker := time.NewTicker(time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			var count int64
			err := r.db.Model(&biz.Task{}).Where("id = ? AND status = ?", id, biz.TaskStatusRunning).Count(&count).Error
			if err == nil && count == 0 {
				cancel()
				return
			}
		}
	}
}

// runCancelShell 执行清理命令，输出追加到任务日志
func (r *Runner) runCancelShell(ctx context.Context, task *biz.Task, logFile string) {
	if task.CancelShell == "" {
		return
	}

	// 超时不能超过停机总时限
	cleanupCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 30*time.Second)
	defer cancel()

	if err := shell.ExecWithLogAppend(cleanupCtx, task.CancelShell, logFile); err != nil {
		r.log.Warn(r.t.Get("failed to run task cancel shell"), slog.Any("task_id", task.ID), slog.Any("err", err))
	}
}
