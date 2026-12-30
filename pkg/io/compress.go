package io

import (
	"archive/zip"
	"bytes"
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"unicode/utf8"

	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/charset"
	"github.com/acepanel/panel/v3/pkg/shell"
)

// archiveFormat kind 为 zip、7z、tar 或单文件压缩命令，filter 为 tar 的压缩选项
type archiveFormat struct {
	suffix, kind, filter string
}

// archiveFormats 复合后缀须排在单后缀前
var archiveFormats = []archiveFormat{
	{".tar.gz", "tar", "-z"}, {".tgz", "tar", "-z"},
	{".tar.bz2", "tar", "-j"}, {".tbz2", "tar", "-j"},
	{".tar.xz", "tar", "-J"}, {".txz", "tar", "-J"},
	{".tar.zst", "tar", "--zstd"}, {".tzst", "tar", "--zstd"},
	{".tar", "tar", ""}, {".zip", "zip", ""}, {".7z", "7z", ""},
	{".gz", "gzip", ""}, {".bz2", "bzip2", ""}, {".xz", "xz", ""}, {".zst", "zstd", ""},
}

// Compress src 为空时压缩整个 dir
func Compress(ctx context.Context, dir string, src []string, dst string) error {
	cmd, err := CompressShell(dir, src, dst, false)
	if err != nil {
		return err
	}
	_, err = shell.Exec(ctx, cmd)
	return err
}

func UnCompress(ctx context.Context, src, dst string) error {
	cmd, err := UnCompressShell(src, dst, false)
	if err != nil {
		return err
	}
	if _, err = shell.Exec(ctx, cmd); err != nil {
		return err
	}
	if format, _ := formatArchiveByPath(src); format.kind == "zip" {
		return FixZipNames(src, dst)
	}
	return nil
}

// FixZipNames 修正 Windows 所打 zip 解压后的文件名
func FixZipNames(src, dst string) error {
	r, err := zip.OpenReader(src)
	if err != nil {
		return err
	}
	defer func() { _ = r.Close() }()
	root, err := os.OpenRoot(dst)
	if err != nil {
		return err
	}
	defer func() { _ = root.Close() }()

	names := []byte(strings.Join(lo.FilterMap(r.File, func(f *zip.File, _ int) (string, bool) {
		return f.Name, f.NonUTF8
	}), "\n"))
	encoding := charset.Detect(names)
	// GBK 解不通时用 zip 默认的 CP437
	if decoded, _ := charset.Decode(names, encoding); bytes.ContainsRune(decoded, utf8.RuneError) {
		encoding = charset.CP437
	}

	var errs []error
	for _, f := range r.File {
		// 3 为 Unix，反斜杠是合法字符
		if f.CreatorVersion>>8 == 3 {
			continue
		}
		name := []byte(f.Name)
		if f.NonUTF8 {
			if name, err = charset.Decode(name, encoding); err != nil {
				return err
			}
		}
		from := filepath.Clean("/" + f.Name)[1:]
		to := filepath.Clean("/" + strings.ReplaceAll(string(name), `\`, "/"))[1:]
		if from == to {
			continue
		}
		info, err := root.Lstat(from)
		if err != nil {
			continue
		}

		if info.IsDir() {
			err = root.MkdirAll(to, 0755)
		} else if err = root.MkdirAll(filepath.Dir(to), 0755); err == nil {
			err = root.Rename(from, to)
		}
		if err != nil {
			errs = append(errs, err)
			continue
		}
		// 清理搬空的旧目录
		for dir := from; dir != "." && !strings.HasPrefix(to+"/", dir+"/"); dir = filepath.Dir(dir) {
			_ = root.Remove(dir)
		}
	}

	return errors.Join(errs...)
}

// CompressShell 生成压缩命令，verbose 时逐文件输出
func CompressShell(dir string, src []string, dst string, verbose bool) (string, error) {
	if !filepath.IsAbs(dir) || !filepath.IsAbs(dst) {
		return "", errors.New("dir and dst must be absolute path")
	}
	format, err := formatArchiveByPath(dst)
	if err != nil {
		return "", err
	}
	if len(src) == 0 {
		src = []string{"."}
	}
	target := shell.Quote(dst)
	sources := strings.Join(lo.Map(src, func(s string, _ int) string { return shell.Quote(s) }), " ")

	var cmd string
	switch format.kind {
	case "zip":
		cmd = fmt.Sprintf("zip -%sr %s -- %s", lo.Ternary(verbose, "", "q"), target, sources)
	case "7z":
		cmd = fmt.Sprintf("{ 7z a -y%s %s -- %s || [ $? -eq 1 ]; }", lo.Ternary(verbose, " -bb1", ""), target, sources)
	case "tar":
		cmd = fmt.Sprintf(
			"{ tar -c%s %s -f %s -- %s || [ $? -eq 1 ]; }",
			lo.Ternary(verbose, " -v", ""),
			format.filter,
			target,
			sources,
		)
	default:
		if len(src) != 1 {
			return "", fmt.Errorf("%s only supports compressing a single file", format.suffix)
		}
		cmd = fmt.Sprintf("%s%s -c -- %s > %s", format.kind, lo.Ternary(verbose, " -v", ""), sources, target)
	}

	return fmt.Sprintf(
		"mkdir -p %s && cd %s && rm -f %s && %s",
		shell.Quote(filepath.Dir(dst)),
		shell.Quote(dir),
		target,
		cmd,
	), nil
}

// UnCompressShell 生成解压命令，zip 解压后需再调用 FixZipNames
func UnCompressShell(src, dst string, verbose bool) (string, error) {
	if !filepath.IsAbs(src) || !filepath.IsAbs(dst) {
		return "", errors.New("src and dst must be absolute path")
	}
	format, err := formatArchiveByPath(src)
	if err != nil {
		return "", err
	}
	source, target := shell.Quote(src), shell.Quote(dst)

	var cmd string
	switch format.kind {
	case "zip", "7z":
		// 65001 让文件名按原始字节落盘
		cmd = fmt.Sprintf(
			"7z x -y%s%s -snld %s -o%s",
			lo.Ternary(verbose, " -bb1", ""),
			lo.Ternary(format.kind == "zip", " -mcp=65001", ""),
			source,
			target,
		)
	case "tar":
		cmd = fmt.Sprintf("tar -x%s %s -f %s -C %s", lo.Ternary(verbose, " -v", ""), format.filter, source, target)
	default:
		name := strings.TrimSuffix(filepath.Base(src), filepath.Ext(src))
		cmd = fmt.Sprintf(
			"%s%s -dc -- %s > %s",
			format.kind,
			lo.Ternary(verbose, " -v", ""),
			source,
			shell.Quote(filepath.Join(dst, name)),
		)
	}

	return fmt.Sprintf("mkdir -p %s && %s", target, cmd), nil
}

func formatArchiveByPath(path string) (archiveFormat, error) {
	name := strings.ToLower(filepath.Base(path))
	for _, format := range archiveFormats {
		if strings.HasSuffix(name, format.suffix) {
			return format, nil
		}
	}
	return archiveFormat{}, errors.New("unknown format")
}
