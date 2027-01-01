package io

import (
	"archive/zip"
	"context"
	"io/fs"
	"os"
	"os/exec"
	"os/user"
	"path/filepath"
	"strings"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/pkg/charset"
	"github.com/acepanel/panel/v3/pkg/shell"
)

// archiveExts 归档格式，支持多文件
var archiveExts = []string{".zip", ".tar", ".tar.gz", ".tgz", ".tar.bz2", ".tar.xz", ".tar.zst", ".7z"}

// singleExts 只能压缩单个文件的格式
var singleExts = []string{".gz", ".bz2", ".xz", ".zst"}

// archiveTools 各格式依赖的外部命令
var archiveTools = map[string][]string{
	".zip": {"zip", "7z"}, ".7z": {"7z"}, ".tar": {"tar"},
	".tar.gz": {"tar", "gzip"}, ".tgz": {"tar", "gzip"}, ".tar.bz2": {"tar", "bzip2"},
	".tar.xz": {"tar", "xz"}, ".tar.zst": {"tar", "zstd"},
	".gz": {"gzip"}, ".bz2": {"bzip2"}, ".xz": {"xz"}, ".zst": {"zstd"},
}

// requireArchiveTools 缺少归档工具时跳过测试
func requireArchiveTools(t *testing.T, ext string) {
	t.Helper()
	for _, tool := range archiveTools[ext] {
		if _, err := exec.LookPath(tool); err != nil {
			t.Skipf("缺少命令 %s", tool)
		}
	}
}

// requireGNU 命令不是 GNU 版本时跳过测试
func requireGNU(t *testing.T, name string) {
	t.Helper()
	if err := exec.CommandContext(t.Context(), name, "--version").Run(); err != nil {
		t.Skipf("%s 不是 GNU 版本", name)
	}
}

func dirExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.IsDir()
}

func fileExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && !info.IsDir()
}

func writeTree(t *testing.T, root string, files map[string]string) {
	t.Helper()
	for name, data := range files {
		path := filepath.Join(root, name)
		must.NoError(t, os.MkdirAll(filepath.Dir(path), 0755))
		must.NoError(t, Write(path, data, 0644))
	}
}

func checkTree(t *testing.T, root string, files map[string]string) {
	t.Helper()
	for name, want := range files {
		got, err := Read(filepath.Join(root, name))
		check.NoError(t, err)
		check.Equal(t, got, want, check.Msgf("文件内容不符: %s", name))
	}
}

func compress(ctx context.Context, dir string, src []string, dst string) error {
	cmd, err := CompressShell(dir, src, dst, false)
	if err != nil {
		return err
	}
	_, err = shell.Exec(ctx, cmd)
	return err
}

func TestWriteCreatesFileWithCorrectContent(t *testing.T) {
	path := filepath.Join(t.TempDir(), "write_test.txt")
	data := "Hello, World!"
	permission := os.FileMode(0644)

	must.NoError(t, Write(path, data, permission))

	content, err := Read(path)
	check.NoError(t, err)
	check.Equal(t, content, data)
}

func TestWriteCreatesTraversableParentDir(t *testing.T) {
	path := filepath.Join(t.TempDir(), "a", "b", "c.txt")
	must.NoError(t, Write(path, "x", 0600))

	info, err := os.Stat(filepath.Dir(path))
	must.NoError(t, err)
	check.True(t, info.Mode().Perm()&0o111 != 0, check.Msgf("父目录应可进入，实际 %o", info.Mode().Perm()))
}

func TestCompress(t *testing.T) {
	abs := t.TempDir()
	src := []string{"compress_test1.txt", "compress_test2.txt"}
	must.NoError(t, Write(filepath.Join(abs, src[0]), "File 1", 0644))
	must.NoError(t, Write(filepath.Join(abs, src[1]), "File 2", 0644))

	for _, ext := range archiveExts {
		t.Run(ext, func(t *testing.T) {
			requireArchiveTools(t, ext)
			check.NoError(t, compress(t.Context(), abs, src, filepath.Join(abs, "compress_test"+ext)))
		})
	}
	for _, ext := range singleExts {
		t.Run(ext, func(t *testing.T) {
			requireArchiveTools(t, ext)
			check.NoError(t, compress(t.Context(), abs, src[:1], filepath.Join(abs, "compress_single"+ext)))
			check.Error(t, compress(t.Context(), abs, src, filepath.Join(abs, "compress_multi"+ext)))
		})
	}
}

func TestUnCompress(t *testing.T) {
	abs := t.TempDir()
	src := []string{"uncompress_test1.txt", "uncompress_test2.txt"}
	must.NoError(t, Write(filepath.Join(abs, src[0]), "File 1", 0644))
	must.NoError(t, Write(filepath.Join(abs, src[1]), "File 2", 0644))

	for _, ext := range archiveExts {
		t.Run(ext, func(t *testing.T) {
			requireArchiveTools(t, ext)
			dst := filepath.Join(abs, "uncompressed"+strings.ReplaceAll(ext, ".", "_"))
			must.NoError(t, compress(t.Context(), abs, src, filepath.Join(abs, "uncompress_test"+ext)))
			must.NoError(t, UnCompress(t.Context(), filepath.Join(abs, "uncompress_test"+ext), dst))

			data, err := Read(filepath.Join(dst, src[0]))
			check.NoError(t, err)
			check.Equal(t, data, "File 1")
			data, err = Read(filepath.Join(dst, src[1]))
			check.NoError(t, err)
			check.Equal(t, data, "File 2")
		})
	}
	for _, ext := range singleExts {
		t.Run(ext, func(t *testing.T) {
			requireArchiveTools(t, ext)
			dst := filepath.Join(abs, "uncompressed_single"+strings.ReplaceAll(ext, ".", "_"))
			must.NoError(t, compress(t.Context(), abs, src[:1], filepath.Join(abs, src[0]+ext)))
			must.NoError(t, UnCompress(t.Context(), filepath.Join(abs, src[0]+ext), dst))

			data, err := Read(filepath.Join(dst, src[0]))
			check.NoError(t, err)
			check.Equal(t, data, "File 1")
		})
	}
}

func TestCompressQuotesNames(t *testing.T) {
	abs := t.TempDir()
	names := []string{"my file.txt", "it's.txt", "-dash.txt", "a$b.txt", "中文 文件.txt"}
	for _, name := range names {
		must.NoError(t, Write(filepath.Join(abs, name), name, 0644))
	}

	for _, ext := range archiveExts {
		t.Run(ext, func(t *testing.T) {
			requireArchiveTools(t, ext)
			archive := filepath.Join(abs, "it's quoted"+ext)
			must.NoError(t, compress(t.Context(), abs, names, archive))
			dst := filepath.Join(abs, "out "+strings.ReplaceAll(ext, ".", "_"))
			must.NoError(t, UnCompress(t.Context(), archive, dst))
			for _, name := range names {
				data, err := Read(filepath.Join(dst, name))
				check.NoError(t, err)
				check.Equal(t, data, name)
			}
		})
	}
}

func TestUnCompressWindowsZip(t *testing.T) {
	requireArchiveTools(t, ".zip")
	encode := func(name, encoding string) *zip.FileHeader {
		data, err := charset.Encode([]byte(name), encoding)
		must.NoError(t, err)
		return &zip.FileHeader{Name: string(data), NonUTF8: true}
	}
	unix := &zip.FileHeader{Name: `unix\name.txt`}
	unix.SetMode(0644)

	for name, tc := range map[string]struct {
		headers []*zip.FileHeader
		want    []string
	}{
		"backslash": {
			headers: []*zip.FileHeader{
				{Name: `internal\backup\`, ExternalAttrs: 0x10}, {Name: `internal\backup\backup.go`}, {Name: `..\escape.txt`}, unix,
			},
			want: []string{".", "escape.txt", "internal", "internal/backup", "internal/backup/backup.go", `unix\name.txt`},
		},
		"gbk": {
			headers: []*zip.FileHeader{
				encode("目录/", "gbk"), encode("目录/文件.txt", "gbk"), encode(`誠\说明.txt`, "gbk"), {Name: "图片/照片.jpg"},
			},
			want: []string{".", "图片", "图片/照片.jpg", "目录", "目录/文件.txt", "誠", "誠/说明.txt"},
		},
		"cp437": {
			headers: []*zip.FileHeader{encode("è.txt", charset.CP437), encode("é.txt", charset.CP437)},
			want:    []string{".", "è.txt", "é.txt"},
		},
	} {
		t.Run(name, func(t *testing.T) {
			abs := t.TempDir()
			archive := filepath.Join(abs, "windows.zip")
			f, err := os.Create(archive)
			must.NoError(t, err)
			w := zip.NewWriter(f)
			for _, header := range tc.headers {
				_, err = w.CreateHeader(header)
				must.NoError(t, err)
			}
			must.NoError(t, w.Close())
			must.NoError(t, f.Close())

			dst := filepath.Join(abs, "out")
			must.NoError(t, UnCompress(t.Context(), archive, dst))
			var got []string
			must.NoError(t, fs.WalkDir(os.DirFS(dst), ".", func(path string, _ fs.DirEntry, err error) error {
				got = append(got, path)
				return err
			}))
			check.DeepEqual(t, got, tc.want)
		})
	}
}

func TestCompressOverwritesExistingArchive(t *testing.T) {
	abs := t.TempDir()
	must.NoError(t, Write(filepath.Join(abs, "old.txt"), "old", 0644))
	must.NoError(t, Write(filepath.Join(abs, "new.txt"), "new", 0644))

	for _, ext := range []string{".zip", ".7z"} {
		t.Run(ext, func(t *testing.T) {
			requireArchiveTools(t, ext)
			archive := filepath.Join(abs, "overwrite"+ext)
			must.NoError(t, compress(t.Context(), abs, []string{"old.txt"}, archive))
			must.NoError(t, compress(t.Context(), abs, []string{"new.txt"}, archive))
			dst := filepath.Join(abs, "overwrite_out"+strings.ReplaceAll(ext, ".", "_"))
			must.NoError(t, UnCompress(t.Context(), archive, dst))
			check.False(t, Exists(filepath.Join(dst, "old.txt")), check.Msgf("旧包里的条目不应残留"))
			check.True(t, Exists(filepath.Join(dst, "new.txt")), check.Msgf("新条目应存在"))
		})
	}
}

func TestCompressShellQuotesArguments(t *testing.T) {
	cmd, err := CompressShell("/data/site dir", []string{"it's.txt", "-dash.txt"}, "/data/out's.tar.gz", false)
	must.NoError(t, err)
	check.Equal(t, cmd, `mkdir -p '/data' && cd '/data/site dir' && rm -f '/data/out'\''s.tar.gz' && { tar -c -z -f '/data/out'\''s.tar.gz' -- 'it'\''s.txt' '-dash.txt' || [ $? -eq 1 ]; }`)

	cmd, err = UnCompressShell("/data/it's.zip", "/data/out dir", false)
	must.NoError(t, err)
	check.Equal(t, cmd, `mkdir -p '/data/out dir' && 7z x -y -mcp=65001 -snld '/data/it'\''s.zip' -o'/data/out dir'`)
}

func TestCompressShellVerbose(t *testing.T) {
	for dst, want := range map[string]string{
		"/data/out.zip":    "zip -r '/data/out.zip' -- 'a'",
		"/data/out.7z":     "{ 7z a -y -bb1 '/data/out.7z' -- 'a' || [ $? -eq 1 ]; }",
		"/data/out.tar.gz": "{ tar -c -v -z -f '/data/out.tar.gz' -- 'a' || [ $? -eq 1 ]; }",
		"/data/out.gz":     "gzip -v -c -- 'a' > '/data/out.gz'",
	} {
		cmd, err := CompressShell("/data", []string{"a"}, dst, true)
		must.NoError(t, err)
		check.True(t, strings.HasSuffix(cmd, want), check.Msgf("%s", cmd))
	}

	for src, want := range map[string]string{
		"/data/in.zip":    "7z x -y -bb1 -mcp=65001 -snld '/data/in.zip' -o'/data/out'",
		"/data/in.7z":     "7z x -y -bb1 -snld '/data/in.7z' -o'/data/out'",
		"/data/in.tar.xz": "tar -x -v -J -f '/data/in.tar.xz' -C '/data/out'",
		"/data/in.zst":    "zstd -v -dc -- '/data/in.zst' > '/data/out/in'",
	} {
		cmd, err := UnCompressShell(src, "/data/out", true)
		must.NoError(t, err)
		check.True(t, strings.HasSuffix(cmd, want), check.Msgf("%s", cmd))
	}
}

func TestCompressFailsWhenDirMissing(t *testing.T) {
	archive := filepath.Join(t.TempDir(), "x.tar.gz")
	check.Error(t, compress(t.Context(), filepath.Join(t.TempDir(), "missing"), nil, archive))
	check.False(t, Exists(archive), check.Msgf("不应产出归档"))
}

func TestFormatArchiveByPath(t *testing.T) {
	for path, want := range map[string]string{
		"a.ZIP": "zip", "a.7z": "7z", "a.tar": "tar", "a.TAR.GZ": "tar -z", "a.tgz": "tar -z",
		"a.tar.bz2": "tar -j", "a.tbz2": "tar -j", "a.tar.xz": "tar -J", "a.txz": "tar -J",
		"a.tar.zst": "tar --zstd", "a.tzst": "tar --zstd",
		"dump.sql.gz": "gzip", "a.bz2": "bzip2", "a.xz": "xz", "a.zst": "zstd",
	} {
		got, err := formatArchiveByPath("/x/" + path)
		check.NoError(t, err, check.Msgf("%s", path))
		check.Equal(t, strings.TrimSpace(got.kind+" "+got.filter), want, check.Msgf("%s", path))
	}
	_, err := formatArchiveByPath("/x/a.rar")
	check.Error(t, err)
}

func TestRemoveDeletesFileOrDirectory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "remove_test")
	must.NoError(t, os.MkdirAll(path, 0755))
	must.True(t, dirExists(path), must.Msgf("前置目录未建成: %s", path))

	check.NoError(t, Remove(path))
	check.False(t, dirExists(path), check.Msgf("目录应已删除: %s", path))
}

func TestChmodChangesPermissions(t *testing.T) {
	path := filepath.Join(t.TempDir(), "chmod_test.txt")
	must.NoError(t, Write(path, "test", 0644))

	check.NoError(t, Chmod(path, 0755))
	info, err := os.Stat(path)
	must.NoError(t, err)
	check.Equal(t, info.Mode().Perm(), os.FileMode(0755))
}

func TestChownChangesOwner(t *testing.T) {
	path := filepath.Join(t.TempDir(), "chown_test.txt")
	must.NoError(t, Write(path, "test", 0644))

	// 改为当前用户无需特权
	u, err := user.Current()
	must.NoError(t, err)
	g, err := user.LookupGroupId(u.Gid)
	must.NoError(t, err)

	check.NoError(t, Chown(path, u.Username, g.Name))
	check.NoError(t, Chown(path, u.Uid, u.Gid))
	check.Error(t, Chown(path, "no-such-user-xyz", g.Name))
}

func TestExistsReturnsTrueForExistingPath(t *testing.T) {
	path := filepath.Join(t.TempDir(), "exists_test.txt")
	must.NoError(t, Write(path, "test", 0644))
	check.True(t, Exists(path), check.Msgf("路径应存在: %s", path))
}

func TestExistsReturnsFalseForNonExistingPath(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nonexistent.txt")
	check.False(t, Exists(path), check.Msgf("路径不应存在: %s", path))
}

func TestEmptyReturnsTrueForEmptyDirectory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "empty_test")
	must.NoError(t, os.MkdirAll(path, 0755))
	check.True(t, Empty(path), check.Msgf("目录应为空: %s", path))
}

func TestEmptyReturnsFalseForNonEmptyDirectory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "nonempty_test")
	must.NoError(t, os.MkdirAll(path, 0755))
	must.NoError(t, Write(filepath.Join(path, "file.txt"), "test", 0644))
	check.False(t, Empty(path), check.Msgf("目录不应为空: %s", path))
}

func TestIsDirReturnsTrueForDirectory(t *testing.T) {
	path := filepath.Join(t.TempDir(), "isdir_test")
	must.NoError(t, os.MkdirAll(path, 0755))
	check.True(t, IsDir(path), check.Msgf("应识别为目录: %s", path))
}

func TestIsDirReturnsFalseForFile(t *testing.T) {
	path := filepath.Join(t.TempDir(), "isfile_test.txt")
	must.NoError(t, Write(path, "test", 0644))
	check.False(t, IsDir(path), check.Msgf("不应识别为目录: %s", path))
}

func TestMvMovesFile(t *testing.T) {
	dir := t.TempDir()
	src := filepath.Join(dir, "mv_src.txt")
	dst := filepath.Join(dir, "mv_dst.txt")
	must.NoError(t, Write(src, "test", 0644))

	check.NoError(t, Mv(t.Context(), src, dst))
	check.True(t, fileExists(dst), check.Msgf("目标文件应存在: %s", dst))
	check.False(t, fileExists(src), check.Msgf("源文件应已移走: %s", src))
}

func TestMvMovesDirToNewPath(t *testing.T) {
	dir := t.TempDir()
	src, dst := filepath.Join(dir, "src", "app"), filepath.Join(dir, "dst", "app")
	writeTree(t, src, map[string]string{"sub/f": "new"})
	must.NoError(t, os.MkdirAll(filepath.Dir(dst), 0755))

	check.NoError(t, Mv(t.Context(), src, dst))
	check.False(t, dirExists(src), check.Msgf("源目录应已移走: %s", src))
	checkTree(t, dst, map[string]string{"sub/f": "new"})
}

func TestMvMergesIntoExistingDir(t *testing.T) {
	dir := t.TempDir()
	src, dst := filepath.Join(dir, "src", "app"), filepath.Join(dir, "dst", "app")
	writeTree(t, src, map[string]string{"sub/f": "new", "g": "new"})
	writeTree(t, dst, map[string]string{"sub/f": "old", "keep/k": "old"})

	check.NoError(t, Mv(t.Context(), src, dst))
	check.False(t, dirExists(src), check.Msgf("源目录应已移走: %s", src))
	check.False(t, dirExists(filepath.Join(dst, "app")), check.Msgf("不应嵌套进目标目录: %s", dst))
	checkTree(t, dst, map[string]string{"sub/f": "new", "g": "new", "keep/k": "old"})
}

func TestMvRefusesAncestorTarget(t *testing.T) {
	dir := t.TempDir()
	writeTree(t, dir, map[string]string{"a/x": "1", "a/b/x": "2", "a/b/b/x": "3"})

	check.Error(t, Mv(t.Context(), filepath.Join(dir, "a", "b"), filepath.Join(dir, "a")))
	checkTree(t, dir, map[string]string{"a/x": "1", "a/b/x": "2", "a/b/b/x": "3"})
}

func TestCpCopiesFile(t *testing.T) {
	requireGNU(t, "cp")
	dir := t.TempDir()
	src := filepath.Join(dir, "cp_src.txt")
	dst := filepath.Join(dir, "cp_dst.txt")
	must.NoError(t, Write(src, "test", 0644))

	check.NoError(t, Cp(t.Context(), src, dst))
	check.True(t, fileExists(dst), check.Msgf("目标文件应存在: %s", dst))
	check.True(t, fileExists(src), check.Msgf("源文件应保留: %s", src))
}

func TestCpMergesIntoExistingDir(t *testing.T) {
	requireGNU(t, "cp")
	dir := t.TempDir()
	src, dst := filepath.Join(dir, "src", "app"), filepath.Join(dir, "dst", "app")
	writeTree(t, src, map[string]string{"sub/f": "new", "g": "new"})
	writeTree(t, dst, map[string]string{"sub/f": "old", "keep/k": "old"})

	check.NoError(t, Cp(t.Context(), src, dst))
	checkTree(t, src, map[string]string{"sub/f": "new", "g": "new"})
	check.False(t, dirExists(filepath.Join(dst, "app")), check.Msgf("不应嵌套进目标目录: %s", dst))
	checkTree(t, dst, map[string]string{"sub/f": "new", "g": "new", "keep/k": "old"})
}

func TestCpReplacesSymlinkInsteadOfTarget(t *testing.T) {
	requireGNU(t, "cp")
	dir := t.TempDir()
	target, link, src := filepath.Join(dir, "real.txt"), filepath.Join(dir, "link.txt"), filepath.Join(dir, "src.txt")
	must.NoError(t, Write(target, "real", 0644))
	must.NoError(t, Write(src, "new", 0644))
	must.NoError(t, os.Symlink(target, link))

	check.NoError(t, Cp(t.Context(), src, link))
	data, _ := Read(target)
	check.Equal(t, data, "real", check.Msgf("不应顺着链接改写目标文件"))
	info, err := os.Lstat(link)
	must.NoError(t, err)
	check.True(t, info.Mode().IsRegular(), check.Msgf("链接应被替换成普通文件"))
}

func TestSize(t *testing.T) {
	requireGNU(t, "du")
	dir := t.TempDir()
	writeTree(t, dir, map[string]string{"a.txt": "12345", "sub/b.txt": "123"})

	size, err := Size(t.Context(), filepath.Join(dir, "a.txt"))
	check.NoError(t, err)
	check.Equal(t, size, int64(5))
}
