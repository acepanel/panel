package api

import "time"

type App struct {
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
	Slug        string    `json:"slug"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	Categories  []string  `json:"categories"`
	Depends     string    `json:"depends"` // 依赖表达式
	Channels    []struct {
		Slug      string `json:"slug"`
		Name      string `json:"name"`
		Panel     string `json:"panel"` // 最低支持面板版本
		Install   string `json:"install"`
		Uninstall string `json:"uninstall"`
		Update    string `json:"update"`
		Version   string `json:"version"`
		Log       string `json:"log"` // 更新日志
	} `json:"channels"`
	Order int `json:"order"`
}

type Apps []*App

func (r *API) Apps() (*Apps, error) {
	return get[Apps](r, "/apps", nil)
}

// AppCallback 应用下载回调
func (r *API) AppCallback(slug string) error {
	return r.callback("/apps/" + slug + "/callback")
}
