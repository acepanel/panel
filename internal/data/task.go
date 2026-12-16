package data

import (
	"errors"
	"os"

	"github.com/leonelquinteros/gotext"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/pkg/types"
)

type taskRepo struct {
	t      *gotext.Locale
	db     *gorm.DB
	runner types.TaskRunner
}

func NewTaskRepo(db *gorm.DB, t *gotext.Locale, runner types.TaskRunner) biz.TaskRepo {
	return &taskRepo{
		t:      t,
		db:     db,
		runner: runner,
	}
}

func (r *taskRepo) HasRunningTask() bool {
	var count int64
	r.db.Model(&biz.Task{}).Where("status = ?", biz.TaskStatusRunning).Or("status = ?", biz.TaskStatusWaiting).Count(&count)
	return count > 0
}

func (r *taskRepo) List(page, limit uint) ([]*biz.Task, int64, error) {
	tasks := make([]*biz.Task, 0)
	var total int64
	err := r.db.Model(&biz.Task{}).Order("id desc").Count(&total).Offset(int((page - 1) * limit)).Limit(int(limit)).Find(&tasks).Error
	return tasks, total, err
}

// ListActive 按入队顺序返回等待中和运行中的任务
func (r *taskRepo) ListActive() ([]*biz.Task, error) {
	tasks := make([]*biz.Task, 0)
	err := r.db.Where("status IN ?", []biz.TaskStatus{biz.TaskStatusWaiting, biz.TaskStatusRunning}).Order("id asc").Find(&tasks).Error
	return tasks, err
}

func (r *taskRepo) Get(id uint) (*biz.Task, error) {
	task := new(biz.Task)
	err := r.db.Model(&biz.Task{}).Where("id = ?", id).First(task).Error
	return task, err
}

func (r *taskRepo) GetByIDs(ids []uint) ([]*biz.Task, error) {
	tasks := make([]*biz.Task, 0)
	err := r.db.Where("id IN ?", ids).Find(&tasks).Error
	return tasks, err
}

func (r *taskRepo) Delete(id uint) error {
	task, err := r.Get(id)
	if err != nil {
		return err
	}
	if task.Status == biz.TaskStatusWaiting || task.Status == biz.TaskStatusRunning {
		return errors.New(r.t.Get("please cancel the task first"))
	}

	if task.Log != "" {
		_ = os.Remove(task.Log)
	}

	return r.db.Where("id = ?", id).Delete(&biz.Task{}).Error
}

func (r *taskRepo) Cancel(id uint) error {
	// 原子地取消等待中的任务，避免与运行器竞争
	result := r.db.Model(&biz.Task{}).Where("id = ? AND status = ?", id, biz.TaskStatusWaiting).Update("status", biz.TaskStatusCanceled)
	if result.Error != nil {
		return result.Error
	}
	if result.RowsAffected > 0 {
		return nil
	}

	task, err := r.Get(id)
	if err != nil {
		return err
	}
	if task.Status != biz.TaskStatusRunning {
		return errors.New(r.t.Get("task is not waiting or running"))
	}

	if !r.runner.Cancel(id) {
		return errors.New(r.t.Get("task has already finished"))
	}
	return nil
}

func (r *taskRepo) Push(task *biz.Task) error {
	// 按与语言无关的 Key 去重
	if task.Key != "" {
		var count int64
		if err := r.db.Model(&biz.Task{}).Where("`key` = ? and (status = ? or status = ?)", task.Key, biz.TaskStatusWaiting, biz.TaskStatusRunning).Count(&count).Error; err != nil {
			return err
		}
		if count > 0 {
			return errors.New(r.t.Get("duplicate submission, please wait for the previous task to end"))
		}
	}

	if err := r.db.Create(task).Error; err != nil {
		return err
	}

	r.runner.Notify()
	return nil
}
