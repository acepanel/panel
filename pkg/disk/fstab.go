package disk

import (
	"cmp"
	"context"
	"fmt"
	"os"
	"strings"

	"github.com/acepanel/panel/v3/pkg/systemctl"
)

type FstabEntry struct {
	Device     string `json:"device"` // UUID=xxx 或 /dev/xxx
	MountPoint string `json:"mount_point"`
	FsType     string `json:"fs_type"`
	Options    string `json:"options"`
	Dump       string `json:"dump"`
	Pass       string `json:"pass"` // fsck 检查顺序
}

// ReadFstab 返回 fstab 的全文
func ReadFstab() (string, error) {
	content, err := os.ReadFile("/etc/fstab")
	return string(content), err
}

func WriteFstab(ctx context.Context, content string) error {
	if err := os.WriteFile("/etc/fstab", []byte(content), 0o644); err != nil {
		return err
	}
	// 挂载单元由 fstab 生成，不重载时 systemd 会卸掉新挂载的文件系统
	return systemctl.DaemonReload(ctx)
}

// EditFstab 把 old 换成 entry，old 为 nil 时追加，entry 为 nil 时删除，其余行原样保留
func EditFstab(content string, old, entry *FstabEntry) string {
	var lines []string
	for line := range strings.Lines(content) {
		line = strings.TrimSuffix(line, "\n")
		item, ok := parseFstabLine(line)
		if old == nil || !ok || item.Device != old.Device || item.MountPoint != old.MountPoint {
			lines = append(lines, line)
		} else if entry != nil {
			lines = append(lines, entry.line())
		}
	}
	if old == nil && entry != nil {
		lines = append(lines, entry.line())
	}

	return strings.Join(lines, "\n") + "\n"
}

// ParseFstab 解析出有效条目
func ParseFstab(content string) []FstabEntry {
	var entries []FstabEntry
	for line := range strings.Lines(content) {
		if entry, ok := parseFstabLine(line); ok {
			entries = append(entries, entry)
		}
	}

	return entries
}

func parseFstabLine(line string) (FstabEntry, bool) {
	fields := strings.Fields(line)
	if len(fields) < 4 || strings.HasPrefix(fields[0], "#") {
		return FstabEntry{}, false
	}

	unescape := strings.NewReplacer(`\040`, " ", `\011`, "\t", `\134`, `\`)
	entry := FstabEntry{
		Device:     unescape.Replace(fields[0]),
		MountPoint: unescape.Replace(fields[1]),
		FsType:     fields[2],
		Options:    unescape.Replace(fields[3]),
	}
	if len(fields) >= 5 {
		entry.Dump = fields[4]
	}
	if len(fields) >= 6 {
		entry.Pass = fields[5]
	}

	return entry, true
}

// line 字段以空白分隔，值里的空白须转义
func (e *FstabEntry) line() string {
	escape := strings.NewReplacer(" ", `\040`, "\t", `\011`, `\`, `\134`)
	return fmt.Sprintf("%s %s %s %s %s %s",
		escape.Replace(e.Device), escape.Replace(e.MountPoint), e.FsType, escape.Replace(e.Options), cmp.Or(e.Dump, "0"), cmp.Or(e.Pass, "0"))
}
