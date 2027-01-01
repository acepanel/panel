package request

type LogList struct {
	Type    string `json:"type" form:"type" query:"type" validate:"required && in:app,db,http"`
	Limit   int    `json:"limit" form:"limit" query:"limit" validate:"min:1 && max:1000"`
	Date    string `json:"date" form:"date" query:"date" validate:"datetime:2006-01-02"`         // 空表示当天
	Level   string `json:"level" form:"level" query:"level" validate:"in:DEBUG,INFO,WARN,ERROR"` // 空表示全部
	Keyword string `json:"keyword" form:"keyword" query:"keyword"`                               // 匹配整条日志
}

type LogExport struct {
	Type      string `json:"type" form:"type" query:"type" validate:"required && in:app,db,http"`
	EntryType string `json:"entry_type" form:"entry_type" query:"entry_type"`                      // 操作类型，空表示全部
	Date      string `json:"date" form:"date" query:"date" validate:"datetime:2006-01-02"`         // 空表示当天
	Level     string `json:"level" form:"level" query:"level" validate:"in:DEBUG,INFO,WARN,ERROR"` // 空表示全部
	Keyword   string `json:"keyword" form:"keyword" query:"keyword"`                               // 匹配整条日志
}

type LogDates struct {
	Type string `json:"type" form:"type" query:"type" validate:"required && in:app,db,http"`
}

type LogClean struct {
	Type string `json:"type" form:"type" validate:"required && in:app,db,http"`
	Date string `json:"date" form:"date" validate:"required && datetime:2006-01-02"` // 清理该日期及之前的日志
}
