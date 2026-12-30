package db

import (
	"errors"
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

func TestMongoDBURI(t *testing.T) {
	const address = "[::1]:27017"
	const uri = "mongodb://user:p%40ss@[::1]:27017/admin?serverSelectionTimeoutMS=10000"
	check.Equal(t, NewMongoDB("user", "p@ss", address, TLSDisabled).uri(), uri)
	check.Equal(t, NewMongoDB("user", "p@ss", address, TLSVerify).uri(), uri+"&tls=true")
	check.Equal(t, NewMongoDB("user", "p@ss", address, TLSSkipVerify).uri(), uri+"&tls=true&tlsAllowInvalidCertificates=true&tlsAllowInvalidHostnames=true")
}

func TestMongoDBScript(t *testing.T) {
	var r *MongoDB

	script, err := r.script(`db.changeUserPassword(%s, %s)`, "app", `a'b"c\d$e`)
	must.NoError(t, err)
	check.Equal(t, script, `db.changeUserPassword("app", "a'b\"c\\d$e")`)

	script, err = r.script(`(%s).includes(%s)`, []string{"admin", "local"}, "shop")
	must.NoError(t, err)
	check.Equal(t, script, `(["admin","local"]).includes("shop")`)

	script, err = r.script(`db.runCommand({ping: 1})`)
	must.NoError(t, err)
	check.Equal(t, script, `db.runCommand({ping: 1})`)
}

func TestMongoDBResult(t *testing.T) {
	var r *MongoDB
	exit := errors.New("exit status 1")

	result, err := r.result("Warning: something\n{\"ok\":1,\"result\":[\"shop\"]}\n", "", nil)
	must.NoError(t, err)
	check.Equal(t, string(result), `["shop"]`)

	_, err = r.result(`{"ok":0,"error":"User \"app@admin\" already exists"}`+"\n", "", nil)
	check.ErrorEqual(t, err, `mongosh: User "app@admin" already exists`)

	_, err = r.result("", "Current Mongosh Log ID: 1\nMongoServerError: Authentication failed.\n\n", exit)
	check.ErrorEqual(t, err, "mongosh: MongoServerError: Authentication failed.")

	_, err = r.result("not json\n", "", exit)
	check.ErrorEqual(t, err, "mongosh: not json")

	_, err = r.result("", "", exit)
	check.ErrorEqual(t, err, "mongosh: exit status 1")

	_, err = r.result("", "", nil)
	check.ErrorEqual(t, err, "mongosh: no result")
}

func TestMongoUserState(t *testing.T) {
	cases := []struct {
		name  string
		roles []mongoRole
		want  UserState
	}{
		{
			name:  "read only",
			roles: []mongoRole{{Role: "read", DB: "shop"}},
			want:  UserState{Exists: true, Others: []string{"read@shop"}},
		},
		{
			name:  "dbOwner on two databases",
			roles: []mongoRole{{Role: "dbOwner", DB: "shop"}, {Role: "dbOwner", DB: "blog"}},
			want:  UserState{Exists: true, Granted: []string{"shop", "blog"}},
		},
		{
			name:  "dbOwner on admin",
			roles: []mongoRole{{Role: "dbOwner", DB: "admin"}, {Role: "dbOwner", DB: "shop"}, {Role: "readWrite", DB: "shop"}},
			want:  UserState{Exists: true, Granted: []string{"shop"}, Others: []string{"dbOwner@admin", "readWrite@shop"}},
		},
		{
			name: "no roles",
			want: UserState{Exists: true},
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			check.DeepEqual(t, mongoUser{User: "app", Roles: tc.roles}.state(), tc.want)
		})
	}
}

func TestMongoDBErrorHidesConnectionString(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	mongo := NewMongoDB("admin", "s3cret-pw", "127.0.0.1:27017", TLSDisabled)

	err := mongo.Ping(t.Context())
	check.ErrorEqual(t, err, "mongosh is not installed")

	fake := "#!/bin/sh\necho 'MongoServerError: Authentication failed.' >&2\nexit 1\n"
	must.NoError(t, os.WriteFile(filepath.Join(dir, "mongosh"), []byte(fake), 0755))
	err = mongo.UserPassword(t.Context(), User{Name: "app"}, "new-pw")
	check.ErrorEqual(t, err, "mongosh: MongoServerError: Authentication failed.")

	must.NoError(t, os.WriteFile(filepath.Join(dir, "mongosh"), []byte("#!/bin/sh\nexit 1\n"), 0755))
	err = mongo.UserPassword(t.Context(), User{Name: "app"}, "new-pw")
	check.ErrorEqual(t, err, "mongosh: exit status 1")
}
