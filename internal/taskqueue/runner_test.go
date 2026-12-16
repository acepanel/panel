package taskqueue

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
)

func newRunnerForTest(t *testing.T) *Runner {
	t.Helper()
	root := app.Root
	app.Root = t.TempDir()
	t.Cleanup(func() { app.Root = root })

	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	if err != nil {
		t.Fatal(err)
	}
	// file::memory: 每个连接是独立的库
	sqlDB, err := db.DB()
	if err != nil {
		t.Fatal(err)
	}
	sqlDB.SetMaxOpenConns(1)
	if err = db.AutoMigrate(&biz.Task{}); err != nil {
		t.Fatal(err)
	}
	return NewRunner(db, slog.New(slog.NewTextHandler(os.Stderr, nil)), stubNotifier{}, gotext.NewLocale("", "en"))
}

type stubNotifier struct{}

func (stubNotifier) SendEvent(biz.NotifyEvent, string, string) {}

// waitStatus 等待任务进入指定状态
func waitStatus(t *testing.T, db *gorm.DB, id uint, status biz.TaskStatus) *biz.Task {
	t.Helper()
	deadline := time.Now().Add(3 * time.Second)
	task := new(biz.Task)
	for time.Now().Before(deadline) {
		if err := db.First(task, id).Error; err == nil && task.Status == status {
			return task
		}
		time.Sleep(20 * time.Millisecond)
	}
	t.Fatalf("task %d did not reach status %s, current: %s", id, status, task.Status)
	return nil
}

func TestRunnerCancelRunning(t *testing.T) {
	r := newRunnerForTest(t)
	marker := filepath.Join(t.TempDir(), "cleanup.done")

	task := &biz.Task{
		Name:        "sleep",
		Status:      biz.TaskStatusWaiting,
		Shell:       "sleep 60",
		CancelShell: "touch " + marker,
	}
	if err := r.db.Create(task).Error; err != nil {
		t.Fatal(err)
	}

	r.Run(t.Context())

	waitStatus(t, r.db, task.ID, biz.TaskStatusRunning)
	if !r.Cancel(task.ID) {
		t.Fatal("Cancel should hit the running task")
	}

	// 清理命令先于 canceled 状态写入完成
	got := waitStatus(t, r.db, task.ID, biz.TaskStatusCanceled)
	if got.Log == "" {
		t.Fatal("task log path should be set")
	}
	if _, err := os.Stat(marker); err != nil {
		t.Fatal("cancel shell was not executed")
	}
}

func TestRunnerStatusChangedExternally(t *testing.T) {
	r := newRunnerForTest(t)
	marker := filepath.Join(t.TempDir(), "cleanup.done")

	stuck := &biz.Task{Name: "stuck", Status: biz.TaskStatusWaiting, Shell: "sleep 60", CancelShell: "touch " + marker}
	must.NoError(t, r.db.Create(stuck).Error)

	r.Run(t.Context())

	waitStatus(t, r.db, stuck.ID, biz.TaskStatusRunning)
	must.NoError(t, r.db.Model(&biz.Task{}).Where("id = ?", stuck.ID).Update("status", biz.TaskStatusCanceled).Error)

	next := &biz.Task{Name: "next", Status: biz.TaskStatusWaiting, Shell: "true"}
	must.NoError(t, r.db.Create(next).Error)

	waitStatus(t, r.db, next.ID, biz.TaskStatusSuccess)
	_, err := os.Stat(marker)
	check.NoError(t, err)
	got := new(biz.Task)
	must.NoError(t, r.db.First(got, stuck.ID).Error)
	check.Equal(t, got.Status, biz.TaskStatusCanceled)
}

func TestRunnerShutdownCanceled(t *testing.T) {
	r := newRunnerForTest(t)
	marker := filepath.Join(t.TempDir(), "cleanup.done")

	task := &biz.Task{
		Name:        "shutdown",
		Status:      biz.TaskStatusWaiting,
		Shell:       "kill -TERM $$",
		CancelShell: "touch " + marker,
	}
	if err := r.db.Create(task).Error; err != nil {
		t.Fatal(err)
	}

	ctx, cancel := context.WithCancel(t.Context())
	r.Run(ctx)

	waitStatus(t, r.db, task.ID, biz.TaskStatusRunning)
	cancel()

	waitStatus(t, r.db, task.ID, biz.TaskStatusCanceled)
	if _, err := os.Stat(marker); err != nil {
		t.Fatal("cancel shell was not executed")
	}
}

func TestRunnerSignaledFailed(t *testing.T) {
	r := newRunnerForTest(t)

	task := &biz.Task{Name: "signaled", Status: biz.TaskStatusWaiting, Shell: "kill -TERM $$"}
	if err := r.db.Create(task).Error; err != nil {
		t.Fatal(err)
	}

	r.Run(t.Context())

	waitStatus(t, r.db, task.ID, biz.TaskStatusFailed)
}

func TestRunnerCancelMiss(t *testing.T) {
	r := newRunnerForTest(t)
	if r.Cancel(1) {
		t.Fatal("Cancel should miss when nothing is running")
	}
}

func TestRunnerWaitingCanceledNotExecuted(t *testing.T) {
	r := newRunnerForTest(t)

	task := &biz.Task{Name: "noop", Status: biz.TaskStatusCanceled, Shell: "true"}
	if err := r.db.Create(task).Error; err != nil {
		t.Fatal(err)
	}

	r.Run(t.Context())

	time.Sleep(200 * time.Millisecond)
	got := new(biz.Task)
	if err := r.db.First(got, task.ID).Error; err != nil {
		t.Fatal(err)
	}
	if got.Status != biz.TaskStatusCanceled {
		t.Fatalf("canceled task should stay canceled, got %s", got.Status)
	}
}

func TestRunnerPreemptFailedLeavesWaiting(t *testing.T) {
	r := newRunnerForTest(t)

	task := &biz.Task{Name: "noop", Status: biz.TaskStatusWaiting, Shell: "true"}
	must.NoError(t, r.db.Create(task).Error)

	// 只让带日志路径的写入失败
	failing := true
	must.NoError(t, r.db.Callback().Update().Before("gorm:update").Register("test:fail_log", func(tx *gorm.DB) {
		if dest, ok := tx.Statement.Dest.(map[string]any); ok && failing {
			if _, ok = dest["log"]; ok {
				_ = tx.AddError(errors.New("disk full"))
			}
		}
	}))

	must.False(t, r.processNext(t.Context()))
	got := new(biz.Task)
	must.NoError(t, r.db.First(got, task.ID).Error)
	check.Equal(t, got.Status, biz.TaskStatusWaiting)
	check.Empty(t, got.Log)

	failing = false
	must.True(t, r.processNext(t.Context()))
	must.NoError(t, r.db.First(got, task.ID).Error)
	check.Equal(t, got.Status, biz.TaskStatusSuccess)
	check.NotEmpty(t, got.Log)
}

func TestRunnerPreemptMissContinues(t *testing.T) {
	r := newRunnerForTest(t)

	task := &biz.Task{Name: "noop", Status: biz.TaskStatusWaiting, Shell: "true"}
	must.NoError(t, r.db.Create(task).Error)
	must.NoError(t, r.db.Model(&biz.Task{}).Where("id = ?", task.ID).Update("status", biz.TaskStatusCanceled).Error)

	must.True(t, r.execute(t.Context(), task))
	got := new(biz.Task)
	must.NoError(t, r.db.First(got, task.ID).Error)
	check.Equal(t, got.Status, biz.TaskStatusCanceled)
	check.Empty(t, got.Log)
}
