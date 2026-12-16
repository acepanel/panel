package api

import (
	"slices"
	"strings"
	"time"
)

type Template struct {
	CreatedAt     time.Time `json:"created_at"`
	UpdatedAt     time.Time `json:"updated_at"`
	Slug          string    `json:"slug"`
	Icon          string    `json:"icon"`
	Name          string    `json:"name"`
	Description   string    `json:"description"`
	Website       string    `json:"website"`
	Categories    []string  `json:"categories"`
	Architectures []string  `json:"architectures"`
	Compose       string    `json:"compose"`
	Environments  []struct {
		Name        string            `json:"name"`
		Description string            `json:"description"`
		Type        string            `json:"type"`              // text、password、number、port、select
		Options     map[string]string `json:"options,omitempty"` // select 类型的选项
		Default     any               `json:"default,omitempty"` // string 或 number
	} `json:"environments"`
	Local bool `json:"local"`
}

type Templates []*Template

func (t Templates) FilterByCategory(category string) Templates {
	filtered := make(Templates, 0)
	for _, tpl := range t {
		if slices.Contains(tpl.Categories, category) {
			filtered = append(filtered, tpl)
		}
	}
	return filtered
}

func (t Templates) FilterByQuery(query string) Templates {
	query = strings.ToLower(query)
	filtered := make(Templates, 0)
	for _, tpl := range t {
		if strings.Contains(strings.ToLower(tpl.Name), query) ||
			strings.Contains(strings.ToLower(tpl.Description), query) ||
			strings.Contains(strings.ToLower(tpl.Website), query) {
			filtered = append(filtered, tpl)
		}
	}
	return filtered
}

func (r *API) Templates() (*Templates, error) {
	return get[Templates](r, "/templates", nil)
}

// TemplateCallback 模版下载回调
func (r *API) TemplateCallback(slug string) error {
	return r.callback("/templates/" + slug + "/callback")
}
