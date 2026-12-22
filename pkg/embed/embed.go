package embed

import (
	"embed"
	"path"
	"strings"
)

//go:embed all:frontend/*
var PublicFS embed.FS

//go:embed all:website/*
var WebsiteFS embed.FS

//go:embed all:locales/*
var LocalesFS embed.FS

//go:embed all:rewrites/*
var RewritesFS embed.FS

//go:embed all:error/*
var ErrorFS embed.FS

// Localized 读取文件的对应语言版本，没有时读取默认版本
func Localized(fsys embed.FS, name, locale string) ([]byte, error) {
	ext := path.Ext(name)
	if content, err := fsys.ReadFile(strings.TrimSuffix(name, ext) + "_" + locale + ext); err == nil {
		return content, nil
	}
	return fsys.ReadFile(name)
}
