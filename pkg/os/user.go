package os

import (
	"os/user"

	"github.com/spf13/cast"
)

// GetUser 返回 uid 对应的用户名，查不到时返回 uid
func GetUser(uid uint32) string {
	id := cast.ToString(uid)
	usr, err := user.LookupId(id)
	if err != nil {
		return id
	}
	return usr.Username
}

// GetGroup 返回 gid 对应的组名，查不到时返回 gid
func GetGroup(gid uint32) string {
	id := cast.ToString(gid)
	usr, err := user.LookupGroupId(id)
	if err != nil {
		return id
	}
	return usr.Name
}
