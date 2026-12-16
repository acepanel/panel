package request

// WebsiteDefaultSite ID 为 0 表示内置默认页
type WebsiteDefaultSite struct {
	ID uint `json:"id" form:"id"`
}
