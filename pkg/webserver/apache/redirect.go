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

// 404 重定向：ErrorDocument 只能内部转到本站的一个路径，再由这个路径上的规则按状态码跳出去
const notFoundPath = "/.ace-404"

// 保留 URI 时从请求行取原始地址（REQUEST_URI 已解码，404 时还是 notFoundPath），跳过绝对形式里的协议与主机；? 由反向引用带进来会被当成不安全的地址拒绝
const (
	requestLineCond = `^\S+\s(?:\w+://[^/?\s]*)?([^?\s]*)\??(\S*)`
	requestTarget   = "%1?%2"
)

// 带 NE 时目标原样发出，空白不编码的话在查询串里会被 Apache 拒绝成 403，在路径里则让 Location 不合法
var targetSpaceEncoder = strings.NewReplacer(" ", "%20", "\t", "%09")

// 旧版保留 URI 时 URL 重定向接 %{REQUEST_URI}，主机名重定向接 $1
const (
	legacyURLSuffix  = "%{REQUEST_URI}"
	legacyHostSuffix = "$1"
)

// redirectFilePattern 匹配重定向配置文件名 (100-199)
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

// parseRedirectFile 读不出重定向的文件返回 nil
func parseRedirectFile(filePath string) *types.Redirect {
	cfg, err := ParseFile(filePath)
	if err != nil {
		return nil
	}

	// 旧版用 mod_alias：Redirect 308 /old /new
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

	// 旧版用 mod_alias：RedirectMatch 308 ^/old(.*)$ /new$1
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

	// 主机名：RewriteCond %{HTTP_HOST} ^host$ [NC] + RewriteRule ^ to [R=308,L,QSD,NE]
	// URL：RewriteRule ^/old$ to [R=308,L,QSD,NE]
	// 404：ErrorDocument 404 /.ace-404 + RewriteRule ^/\.ace-404$ to [R=308,L,QSD,NE]
	// 保留 URI 时规则前面多一条 RewriteCond %{THE_REQUEST}，目标接 %1?%2，标志是 [R=308,L,NE]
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

	// 旧版把目标当成错误页：ErrorDocument 404 /custom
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

// parseRewriteStatus 从 RewriteRule 的 flag（如 [R=308,L]）提取状态码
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

	cfg := &conf.Config{}
	cfg.Append(conf.Cmt("Auto-generated by AcePanel. DO NOT EDIT MANUALLY!"))

	// 目标里的 % 与 $ 是字面量；带 NE 才原样发出，否则编码过的目标会被再编码一遍，与 nginx 的 return 一致
	to, flags := types.EscapeRewriteTarget(targetSpaceEncoder.Replace(redirect.To)), fmt.Sprintf("[R=%d,L,QSD,NE]", statusCode)
	// 与 nginx 一致：保留 URI 即接上原始路径与查询串，不保留时连查询串一起丢掉
	if redirect.KeepURI {
		to, flags = to+requestTarget, fmt.Sprintf("[R=%d,L,NE]", statusCode)
	}
	// %1、%2 取的是最后一条条件的捕获，请求行条件要紧挨着规则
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
		// 只匹配这一个路径，同 nginx 的 location =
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
		// php-fpm 发回来的 404 默认原样透传，不走 ErrorDocument；nginx 那边开着 fastcgi_intercept_errors，同样会跳
		cfg.Append(conf.Blk("FilesMatch", `\.php$`).Append(conf.Dir("ProxyErrorOverride", "On", "404")))
	}

	return Export(cfg) + "\n"
}
