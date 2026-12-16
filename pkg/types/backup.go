package types

import "time"

type BackupStorageInfo struct {
	// S3
	AccessKey string `json:"access_key"`
	SecretKey string `json:"secret_key"`
	Style     string `json:"style" validate:"required_if:Type,s3 && in:virtual-hosted,path"`
	Region    string `json:"region"`
	Endpoint  string `json:"endpoint" validate:"required_if:Type,s3"`
	Scheme    string `json:"scheme" validate:"required_if:Type,s3 && in:http,https"`
	Bucket    string `json:"bucket" validate:"required_if:Type,s3"`

	// SFTP / WebDAV
	URL        string `json:"url"`
	Host       string `json:"host"`
	Port       int    `json:"port" validate:"min:1 && max:65535"`
	Username   string `json:"username"`
	Password   string `json:"password"`
	PrivateKey string `json:"private_key"`

	Path string `json:"path"`
}

type BackupFile struct {
	Name string    `json:"name"`
	Path string    `json:"path"`
	Size string    `json:"size"`
	Time time.Time `json:"time"`
}

type BackupGroup struct {
	Name  string        `json:"name"`  // 备份目标，文件名解析不出目标时为文件名
	Items []*BackupFile `json:"items"` // 从新到旧
}
