package db

import (
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestMongoDBScript(t *testing.T) {
	var r *MongoDB

	script, err := r.script(`db.getSiblingDB('admin').changeUserPassword(%s,%s)`, "app", `a'b"c\d$e`)
	must.NoError(t, err)
	check.Equal(t, script, `db.getSiblingDB('admin').changeUserPassword("app","a'b\"c\\d$e")`)

	script, err = r.script(`db.runCommand({ping:1})`)
	must.NoError(t, err)
	check.Equal(t, script, `db.runCommand({ping:1})`)
}
