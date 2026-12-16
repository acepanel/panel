package request

type ToolboxLogScan struct {
	Type string `form:"type" json:"type" validate:"required && in:panel,cron,website,mysql,docker,system"`
}

type ToolboxLogClean struct {
	Type  string   `form:"type" json:"type" validate:"required && in:panel,cron,website,mysql,docker,system"`
	Paths []string `form:"paths" json:"paths" validate:"required"`
}
