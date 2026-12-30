package rule

import (
	"testing"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"github.com/libtnb/validator"
	"gorm.io/gorm"
)

func TestExists(t *testing.T) {
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{})
	must.NoError(t, err)
	must.NoError(t, db.Exec("CREATE TABLE sites (name TEXT, alias TEXT)").Error)
	must.NoError(t, db.Exec("INSERT INTO sites VALUES ('blog', 'www')").Error)

	v := validator.MustNew(validator.WithFallibleRules(FallibleRules(db, gotext.NewLocale("", "en"))...))
	valid := func(rule, value string) bool {
		t.Helper()
		result, err := v.Map(map[string]string{"name": value}, map[string]string{"name": rule})
		must.NoError(t, err)
		return result.Validate(t.Context()) == nil
	}

	check.True(t, valid("exists:sites,name", "blog"))
	check.False(t, valid("exists:sites,name", "shop"))
	check.False(t, valid("not_exists:sites,name", "blog"))
	check.True(t, valid("not_exists:sites,name", "shop"))
	// 任一字段命中即算存在
	check.True(t, valid("exists:sites,name,alias", "www"))
	check.False(t, valid("not_exists:sites,name,alias", "www"))
}
