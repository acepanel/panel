package request

import (
	"mime/multipart"
	"net/http"

	"github.com/spf13/cast"
)

type FileList struct {
	Path          string `json:"path" form:"path" validate:"required && unix_path"`
	Sort          string `json:"sort" form:"sort"`
	Keyword       string `form:"keyword" json:"keyword"`
	Sub           bool   `form:"sub" json:"sub"`
	ExcludeHidden bool   `form:"exclude_hidden" json:"exclude_hidden"`
}

func (r *FileList) Prepare(req *http.Request) error {
	r.Sub = cast.ToBool(req.FormValue("sub"))
	r.ExcludeHidden = cast.ToBool(req.FormValue("exclude_hidden"))
	return nil
}

type FilePath struct {
	Path string `json:"path" form:"path" validate:"required && unix_path"`
}

type FileContent struct {
	Path     string `json:"path" form:"path" validate:"required && unix_path"`
	Encoding string `json:"encoding" form:"encoding"`
}

type FileTail struct {
	Path      string `json:"path" form:"path"`
	Service   string `json:"service" form:"service"`
	Container string `json:"container" form:"container"`
	Offset    int    `json:"offset" form:"offset"`
	Limit     int    `json:"limit" form:"limit"`
	Cursor    string `json:"cursor" form:"cursor"`
	// Size 首屏返回的文件大小，作为反向分页锚点
	Size int64 `json:"size" form:"size"`
}

type FileFollow struct {
	Path      string `json:"path" form:"path"`
	Service   string `json:"service" form:"service"`
	Container string `json:"container" form:"container"`
	// Offset 首屏锚点的字节位置，从此处开始跟踪
	Offset int64 `json:"offset" form:"offset"`
}

type FileCreate struct {
	Dir  bool   `json:"dir" form:"dir"`
	Path string `json:"path" form:"path" validate:"required && unix_path"`
}

type FileSave struct {
	Path     string `form:"path" json:"path" validate:"required && unix_path"`
	Content  string `form:"content" json:"content"`
	Encoding string `form:"encoding" json:"encoding"`
}

type FileControl struct {
	Source string `form:"source" json:"source" validate:"required && unix_path"`
	Target string `form:"target" json:"target" validate:"required && unix_path"`
	Force  bool   `form:"force" json:"force"`
}

type FileRemoteDownload struct {
	Path string `form:"path" json:"path" validate:"required && unix_path"`
	URL  string `form:"url" json:"url" validate:"required && url"`
}

type FilePermission struct {
	Path      string `form:"path" json:"path" validate:"required && unix_path"`
	Mode      string `form:"mode" json:"mode" validate:"required"`
	Owner     string `form:"owner" json:"owner" validate:"required"`
	Group     string `form:"group" json:"group" validate:"required"`
	Recursive bool   `form:"recursive" json:"recursive"`
}

type FileCompress struct {
	Dir   string   `form:"dir" json:"dir" validate:"required && unix_path"`
	Paths []string `form:"paths" json:"paths" validate:"required && unique && dive && required"`
	File  string   `form:"file" json:"file" validate:"required && unix_path"`
}

type FileUnCompress struct {
	File          string `form:"file" json:"file" validate:"required && unix_path"`
	Path          string `form:"path" json:"path" validate:"required && unix_path"`
	SetPermission bool   `form:"set_permission" json:"set_permission"` // 解压后设置 www 权限
}

type FileShareCreate struct {
	Path         string `form:"path" json:"path" validate:"required && unix_path"`
	MaxDownloads uint   `form:"max_downloads" json:"max_downloads"` // 0 表示不限
	ExpireHours  uint   `form:"expire_hours" json:"expire_hours" validate:"required && min:1 && max:8760"`
}

type FileFavoriteCreate struct {
	Path   string `form:"path" json:"path" validate:"required && unix_path"`
	Remark string `form:"remark" json:"remark"`
}

type FileFavoriteUpdate struct {
	ID     uint   `json:"id" form:"id" uri:"id" validate:"required && exists:file_favorites,id"`
	Remark string `form:"remark" json:"remark"`
}

type FileFavoriteOrder struct {
	IDs []uint `form:"ids" json:"ids" validate:"required"`
}

type FileShareToken struct {
	Token string `json:"token" form:"token" uri:"token" validate:"required"`
}

type FileUpload struct {
	Path  string                `form:"path" validate:"required && unix_path"`
	Force bool                  `form:"force"` // 覆盖已存在的文件
	File  *multipart.FileHeader `form:"file" validate:"required"`
}

// ChunkUploadFile 分块上传的文件标识
type ChunkUploadFile struct {
	Path     string `json:"path" form:"path" validate:"required && unix_path"` // 目标目录
	FileName string `json:"file_name" form:"file_name" validate:"required"`
	FileHash string `json:"file_hash" form:"file_hash" validate:"required && len:64"` // SHA256
}

type ChunkUploadStart struct {
	ChunkUploadFile
	ChunkCount int  `json:"chunk_count" validate:"required && min:1"`
	ChunkSize  int  `json:"chunk_size" validate:"required && min:1"` // 单位字节
	Force      bool `json:"force"`                                   // 覆盖已存在的文件
}

type ChunkUpload struct {
	ChunkUploadFile
	ChunkIndex int                   `form:"chunk_index" validate:"min:0"`
	ChunkHash  string                `form:"chunk_hash"` // SHA256，为空时不校验
	File       *multipart.FileHeader `form:"file" validate:"required"`
}

type ChunkUploadFinish struct {
	ChunkUploadFile
	ChunkCount int  `json:"chunk_count" validate:"required && min:1"`
	Force      bool `json:"force"` // 覆盖已存在的文件
}
