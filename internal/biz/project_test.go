package biz_test

import (
	"log/slog"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"

	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/internal/request"
)

// 改成已有的名称时直接拒绝，不能停掉服务或覆盖对方的服务文件
func TestProjectUpdateDuplicateName(t *testing.T) {
	usecase := biz.NewProjectUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), &mocks.ProjectRepo{
		GetEntityFunc:  func(id uint) (*biz.Project, error) { return &biz.Project{ID: id, Name: "a"}, nil },
		NameExistsFunc: func(name string) (bool, error) { return name == "b", nil },
	}, nil)

	check.ErrorContains(t, usecase.Update(t.Context(), &request.ProjectUpdate{ID: 1, Name: "b"}), "already exists")
}
