package request

type ProcessKill struct {
	PID int32 `json:"pid" validate:"required"`
}

type ProcessDetail struct {
	PID int32 `json:"pid" form:"pid" query:"pid" validate:"required"`
}

// ProcessSignal Signal 取 Linux 信号编号
type ProcessSignal struct {
	PID    int32 `json:"pid" validate:"required"`
	Signal int   `json:"signal" validate:"required && in:1,2,9,10,12,15,18,19"`
}

type ProcessList struct {
	Page    uint   `json:"page" form:"page" query:"page"`
	Limit   uint   `json:"limit" form:"limit" query:"limit"`
	Sort    string `json:"sort" form:"sort" query:"sort" validate:"in:pid,name,cpu,rss,start_time,ppid,num_threads"`
	Order   string `json:"order" form:"order" query:"order" validate:"in:asc,desc"`
	Status  string `json:"status" form:"status" query:"status" validate:"in:R,S,T,I,Z,W,L"`
	Keyword string `json:"keyword" form:"keyword" query:"keyword"`
}
