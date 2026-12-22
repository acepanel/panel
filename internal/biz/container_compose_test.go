package biz_test

import (
	"context"
	"log/slog"
	"path/filepath"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/internal/biz"
	mocks "github.com/acepanel/panel/v3/internal/mocks/biz"
	"github.com/acepanel/panel/v3/pkg/types"
)

func TestContainerComposeContainers(t *testing.T) {
	labels := func(project, dir string) []types.KV {
		return []types.KV{
			{Key: "com.docker.compose.project", Value: project},
			{Key: "com.docker.compose.project.working_dir", Value: dir},
		}
	}
	composeDir := filepath.Join(app.Root, "compose")
	containerRepo := &mocks.ContainerRepo{
		ListAllFunc: func(context.Context) ([]types.Container, error) {
			return []types.Container{
				{Name: "blog-web-1", Labels: labels("blog", filepath.Join(composeDir, "blog"))},
				{Name: "renamed-db-1", Labels: labels("renamed", filepath.Join(composeDir, "blog"))},
				{Name: "blog2-web-1", Labels: labels("blog2", filepath.Join(composeDir, "blog2"))},
				{Name: "outside-web-1", Labels: labels("blog", "/srv/blog")},
				{Name: "standalone"},
			}, nil
		},
	}
	uc := biz.NewContainerComposeUsecase(gotext.NewLocale("", "en"), slog.New(slog.DiscardHandler), &mocks.ContainerComposeRepo{}, containerRepo)

	containers, err := uc.Containers(t.Context(), "blog")
	must.NoError(t, err)
	check.DeepEqual(t, lo.Map(containers, func(item types.Container, _ int) string { return item.Name }), []string{"blog-web-1", "renamed-db-1"})

	containers, err = uc.Containers(t.Context(), "missing")
	must.NoError(t, err)
	check.NotNil(t, containers) // 前端按数组处理
	check.Len(t, containers, 0)
}
