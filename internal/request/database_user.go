package request

type DatabaseUserCreate struct {
	ServerID   uint     `form:"server_id" json:"server_id" validate:"required && exists:database_servers,id"`
	Username   string   `form:"username" json:"username" validate:"required && not_in:root,admin && regex:\"^[A-Za-z0-9_.-]{1,63}$\""`
	Password   string   `form:"password" json:"password" validate:"required"`
	Host       string   `form:"host" json:"host"`
	Privileges []string `form:"privileges" json:"privileges"`
	Remark     string   `form:"remark" json:"remark"`
}

type DatabaseUserUpdate struct {
	ID       uint     `form:"id" json:"id" validate:"required && exists:database_users,id"`
	Password string   `form:"password" json:"password"` // 空为不改
	Grant    []string `form:"grant" json:"grant"`       // 这次要授权的库
	Revoke   []string `form:"revoke" json:"revoke"`     // 这次要收回的库
	Remark   string   `form:"remark" json:"remark"`
}

type DatabaseUserUpdateRemark struct {
	ID     uint   `form:"id" json:"id" validate:"required && exists:database_users,id"`
	Remark string `form:"remark" json:"remark"`
}
