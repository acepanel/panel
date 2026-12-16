package request

type MonitorSetting struct {
	Enabled   bool `json:"enabled"`
	Days      uint `json:"days"`
	Interval  uint `json:"interval" validate:"required && min:1 && max:120"` // 单位分钟
	AlertDays uint `json:"alert_days" validate:"min:1 && max:365"`           // 告警记录保留天数
}

type MonitorList struct {
	Start int64 `json:"start"`
	End   int64 `json:"end"`
}
