package service

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/app"
	"github.com/acepanel/panel/v3/pkg/types"
)

func TestPHPModuleListBuiltin(t *testing.T) {
	root := app.Root
	t.Cleanup(func() { app.Root = root })
	app.Root = t.TempDir()
	bin := filepath.Join(app.Root, "server/php/85/bin")
	must.NoError(t, os.MkdirAll(bin, 0o755))
	must.NoError(t, os.WriteFile(filepath.Join(bin, "php"), []byte(`#!/bin/sh
printf '[PHP Modules]\nCore\nbz2\nZend OPcache\n'
[ "$1" = "-n" ] || printf 'zip\n'
printf '\n[Zend Modules]\nZend OPcache\n'
`), 0o755))

	modules, err := (&EnvironmentPHPService{t: gotext.NewLocale("", "en")}).moduleList(t.Context(), 85)
	must.NoError(t, err)
	must.Len(t, lo.UniqBy(modules, func(item types.EnvironmentPHPModule) string { return item.Slug }), len(modules))

	installed := lo.FilterMap(modules, func(item types.EnvironmentPHPModule, _ int) (string, bool) {
		return item.Slug, item.Installed
	})
	check.DeepEqual(t, installed, []string{"zip", "bz2", "Core", "Zend OPcache"})
	builtin := lo.FilterMap(modules, func(item types.EnvironmentPHPModule, _ int) (string, bool) {
		return item.Slug, item.Builtin
	})
	check.DeepEqual(t, builtin, []string{"bz2", "Core", "Zend OPcache"})
}
