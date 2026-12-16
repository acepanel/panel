package types

import (
	"fmt"
	"os"
	"strings"

	lop "github.com/samber/lo/parallel"
	"golang.org/x/crypto/bcrypt"
)

// WriteUserFile 生成加密的用户文件，返回是否有用户
func WriteUserFile(userFile, suffix, sep string) (bool, error) {
	content, err := os.ReadFile(userFile)
	if err != nil {
		return false, nil //nolint:nilerr
	}

	type entry struct {
		user, password string
		plain          bool
	}
	users := make([]entry, 0)
	for line := range strings.SplitSeq(string(content), "\n") {
		user, password, ok := strings.Cut(strings.TrimSpace(line), ":")
		if !ok || user == "" || strings.HasPrefix(user, "#") {
			continue
		}
		password, plain := strings.CutPrefix(password, "{PLAIN}")
		users = append(users, entry{user, password, plain})
	}

	// bcrypt 计算慢，须并行
	type hashed struct {
		line string
		err  error
	}
	results := lop.Map(users, func(u entry, _ int) hashed {
		// 不带 {PLAIN} 的哈希口令原样保留
		if !u.plain && (strings.HasPrefix(u.password, "$") || strings.HasPrefix(u.password, "{SHA}")) {
			return hashed{line: u.user + sep + u.password}
		}
		hash, err := bcrypt.GenerateFromPassword([]byte(u.password), bcrypt.DefaultCost)
		return hashed{line: u.user + sep + string(hash), err: err}
	})

	lines := make([]string, 0, len(results))
	for _, r := range results {
		if r.err != nil {
			return false, r.err
		}
		lines = append(lines, r.line)
	}

	if err = os.WriteFile(userFile+suffix, []byte(strings.Join(lines, "\n")+"\n"), 0600); err != nil {
		return false, fmt.Errorf("failed to write user file: %w", err)
	}

	return len(lines) > 0, nil
}
