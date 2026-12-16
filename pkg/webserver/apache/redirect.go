package apache

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"

	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

// notFoundPath 404 重定向的内部中转路径
const notFoundPath = "/.ace-404"

// 保留 URI 时从请求行取未解码的路径与查询串
const (
	requestLineCond = `^\S+\s(?:\w+://[^/?\s]*)?([^?\s]*)\??(\S*)`
	requestTarget   = "%1?%2"
)

// targetSpaceEncoder NE 不编码空白
var targetSpaceEncoder = strings.NewReplacer(" ", "%20", "\t", "%09")

// 旧版保留 URI 时追加的后缀
const (
	legacyURLSuffix  = "%{REQUEST_URI}"
	legacyHostSuffix = "$1"
)

var redirectFilePattern = regexp.MustCompile(`^(\d{3})-redirect\.conf$`)

func parseRedirectFiles(siteDir string) []types.Redirect {
	var redirects []types.Redirect
	for _, file := range conf.ListFiles(siteDir, redirectFilePattern, redirectStartNum, redirectEndNum) {
		if redirect := parseRedirectFile(file); redirect != nil {
			redirects = append(redirects, *redirect)
		}
	}
	return redirects
}

// parseRedirectFile 无法识别时返回 nil
func parseRedirectFile(filePath string) *types.Redirect {
	cfg, err := ParseFile(filePath)
	if err != nil {
		return nil
	}

	// 旧版 Redirect 写法
	if d := cfg.FindOne("Redirect"); d != nil {
		vals := d.Values()
		if len(vals) >= 3 {
			code, _ := strconv.Atoi(vals[0])
			return &types.Redirect{
				Type:       types.RedirectTypeURL,
				From:       vals[1],
				To:         vals[2],
				StatusCode: code,
			}
		}
	}

	// 旧版 RedirectMatch 写法
	if d := cfg.FindOne("RedirectMatch"); d != nil {
		vals := d.Values()
		if len(vals) >= 3 {
			code, _ := strconv.Atoi(vals[0])
			to := vals[2]
			keepURI := strings.Contains(to, "$1")
			to = strings.TrimSuffix(to, "$1")
			from := strings.TrimPrefix(vals[1], "^")
			from = strings.TrimSuffix(from, "(.*)$")
			from = strings.TrimSuffix(from, "$")
			return &types.Redirect{
				Type:       types.RedirectTypeURL,
				From:       from,
				To:         to,
				KeepURI:    keepURI,
				StatusCode: code,
			}
		}
	}

	// 当前的 RewriteRule 写法
	if rule := cfg.FindOne("RewriteRule"); rule != nil && len(rule.Args) >= 2 {
		r := &types.Redirect{Type: types.RedirectTypeURL, StatusCode: types.DefaultRedirectStatus}
		suffixes := []string{requestTarget}
		hostCond, _ := lo.Find(cfg.Find("RewriteCond"), func(cond *conf.Directive) bool {
			return cond.Arg(0) == "%{HTTP_HOST}"
		})
		switch {
		case cfg.FindOne("ErrorDocument") != nil:
			r.Type = types.RedirectType404
		case hostCond != nil:
			r.Type = types.RedirectTypeHost
			r.From = types.UnquoteMeta(strings.TrimSuffix(strings.TrimPrefix(hostCond.Arg(1), "^"), "$"))
			suffixes = append(suffixes, legacyHostSuffix)
		default:
			r.From = types.UnquoteMeta(strings.TrimSuffix(strings.TrimPrefix(rule.Arg(0), "^"), "$"))
			suffixes = append(suffixes, legacyURLSuffix)
		}
		for _, suffix := range suffixes {
			if r.To, r.KeepURI = types.CutRewriteTarget(rule.Arg(1), suffix); r.KeepURI {
				break
			}
		}
		for _, flag := range rule.ArgsFrom(2) {
			if code := parseRewriteStatus(flag); code > 0 {
				r.StatusCode = code
			}
		}
		return r
	}

	// 旧版把目标作为 404 错误页
	if d := cfg.FindOne("ErrorDocument"); d != nil {
		vals := d.Values()
		if len(vals) >= 2 && vals[0] == "404" {
			return &types.Redirect{
				Type:       types.RedirectType404,
				To:         vals[1],
				StatusCode: types.DefaultRedirectStatus,
			}
		}
	}

	return nil
}

// parseRewriteStatus 提取 R 标志的状态码
func parseRewriteStatus(flag string) int {
	for part := range strings.SplitSeq(strings.Trim(flag, "[]"), ",") {
		if rest, ok := strings.CutPrefix(part, "R="); ok {
			code, _ := strconv.Atoi(rest)
			return code
		}
	}
	return 0
}

func writeRedirectFiles(siteDir string, redirects []types.Redirect) error {
	if len(redirects) > redirectEndNum-redirectStartNum+1 {
		return fmt.Errorf("redirect rules exceed limit (%d)", redirectEndNum-redirectStartNum+1)
	}
	if err := conf.ClearFiles(siteDir, redirectFilePattern, redirectStartNum, redirectEndNum); err != nil {
		return err
	}

	for i, redirect := range redirects {
		filePath := filepath.Join(siteDir, fmt.Sprintf("%03d-redirect.conf", redirectStartNum+i))
		if err := os.WriteFile(filePath, []byte(generateRedirectConfig(redirect)), 0600); err != nil {
			return fmt.Errorf("failed to write redirect config: %w", err)
		}
	}

	return nil
}

func generateRedirectConfig(redirect types.Redirect) string {
	statusCode := redirect.Status()

	cfg := conf.NewGenerated()

	// 目标中的 % 与 $ 按字面量处理，带 NE 避免重复编码
	to, flags := types.EscapeRewriteTarget(targetSpaceEncoder.Replace(redirect.To)), fmt.Sprintf("[R=%d,L,QSD,NE]", statusCode)
	// 不保留 URI 时丢弃查询串，与 nginx 一致
	if redirect.KeepURI {
		to, flags = to+requestTarget, fmt.Sprintf("[R=%d,L,NE]", statusCode)
	}
	// %1、%2 取最后一条条件的捕获，请求行条件须紧邻规则
	addRule := func(pattern string) {
		if redirect.KeepURI {
			cfg.Append(conf.Dir("RewriteCond", "%{THE_REQUEST}", requestLineCond))
		}
		cfg.Append(conf.Dir("RewriteRule", pattern, to, flags))
	}

	switch redirect.Type {
	case types.RedirectTypeURL:
		cfg.Append(conf.Cmt(fmt.Sprintf("URL redirect: %s -> %s", redirect.From, redirect.To)))
		cfg.Append(conf.Dir("RewriteEngine", "on"))
		// 精确匹配，同 nginx 的 location =
		addRule("^" + regexp.QuoteMeta(redirect.From) + "$")

	case types.RedirectTypeHost:
		cfg.Append(conf.Cmt(fmt.Sprintf("Host redirect: %s -> %s", redirect.From, redirect.To)))
		cfg.Append(conf.Dir("RewriteEngine", "on"))
		cfg.Append(conf.Dir("RewriteCond", "%{HTTP_HOST}", "^"+regexp.QuoteMeta(redirect.From)+"$", "[NC]"))
		addRule("^")

	case types.RedirectType404:
		cfg.Append(conf.Cmt("404 redirect -> " + redirect.To))
		cfg.Append(conf.Dir("ErrorDocument", "404", notFoundPath))
		cfg.Append(conf.Dir("RewriteEngine", "on"))
		addRule("^" + regexp.QuoteMeta(notFoundPath) + "$")
		// PHP 返回的 404 默认不走 ErrorDocument
		cfg.Append(conf.Blk("FilesMatch", `\.php$`).Append(conf.Dir("ProxyErrorOverride", "On", "404")))
	}

	return Export(cfg) + "\n"
}
