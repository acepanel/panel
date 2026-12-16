package request

type DatabaseESIndices struct {
	ServerID uint `form:"server_id" json:"server_id" query:"server_id" validate:"required && exists:database_servers,id"`
}

type DatabaseESIndexCreate struct {
	ServerID uint   `form:"server_id" json:"server_id" validate:"required && exists:database_servers,id"`
	Name     string `form:"name" json:"name" validate:"required"`
}

type DatabaseESIndexDelete struct {
	ServerID uint   `form:"server_id" json:"server_id" validate:"required && exists:database_servers,id"`
	Name     string `form:"name" json:"name" validate:"required"`
}

// DatabaseESData 搜索文档列表
type DatabaseESData struct {
	Paginate
	ServerID uint   `form:"server_id" json:"server_id" query:"server_id" validate:"required && exists:database_servers,id"`
	Index    string `form:"index" json:"index" query:"index" validate:"required"`
	Search   string `form:"search" json:"search" query:"search"`
}

type DatabaseESDocumentGet struct {
	ServerID uint   `form:"server_id" json:"server_id" query:"server_id" validate:"required && exists:database_servers,id"`
	Index    string `form:"index" json:"index" query:"index" validate:"required"`
	ID       string `form:"id" json:"id" query:"id" validate:"required"`
}

// DatabaseESDocumentSet 创建或更新文档
type DatabaseESDocumentSet struct {
	ServerID uint   `form:"server_id" json:"server_id" validate:"required && exists:database_servers,id"`
	Index    string `form:"index" json:"index" validate:"required"`
	ID       string `form:"id" json:"id"`
	Body     string `form:"body" json:"body" validate:"required"`
}

type DatabaseESDocumentDelete struct {
	ServerID uint   `form:"server_id" json:"server_id" validate:"required && exists:database_servers,id"`
	Index    string `form:"index" json:"index" validate:"required"`
	ID       string `form:"id" json:"id" validate:"required"`
}
