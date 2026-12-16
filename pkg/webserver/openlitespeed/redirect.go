package openlitespeed

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

const (
	// redirectMeta 记录重定向的用户定义顺序
	redirectMeta = "redirect"
	// keepURISuffix 保留 URI 时追加到目标后的路径
	keepURISuffix = "%{REQUEST_URI}"
)

var (
	hostCondPattern     = regexp.MustCompile(`^%\{HTTP_HOST\}\s+\^(.+)\$\s+\[NC\]$`)
	redirectRulePattern = regexp.MustCompile(`^\^(.+)\$\s+(\S+)\s+\[R=(\d+),L(?:,QSD)?]$`)
)

// loadRedirects 按写入序号还原重定向顺序
func (v *baseVhost) loadRedirects(cfg *conf.Config) {
	type indexed struct {
		index    int
		redirect types.Redirect
	}
	var found []indexed
	add := func(meta string, r types.Redirect) {
		index, _ := strconv.Atoi(meta)
		found = append(found, indexed{index: index, redirect: r})
	}

	// 兼容旧版的 redirect 上下文
	for _, ctx := range cfg.Blocks("context") {
		if !strings.EqualFold(ctx.Value("type"), "redirect") {
			continue
		}
		from, keepURI := strings.CutSuffix(strings.TrimPrefix(ctx.Arg(0), "exp:^"), "(.*)$")
		code, _ := strconv.Atoi(ctx.Value("statusCode"))
		add("", types.Redirect{
			Type:       types.RedirectTypeURL,
			From:       strings.TrimSuffix(from, "$"),
			To:         strings.TrimSuffix(ctx.Value("location"), "$1"),
			KeepURI:    keepURI,
			StatusCode: code,
		})
	}

	for _, page := range cfg.Blocks("errorpage") {
		if page.Arg(0) == "404" {
			add(page.Meta(redirectMeta), types.Redirect{
				Type:       types.RedirectType404,
				To:         page.Value("url"),
				StatusCode: types.DefaultRedirectStatus,
			})
		}
	}

	if rw := cfg.GetBlock("rewrite"); rw != nil {
		// 带序号注释或 HTTP_HOST 条件的规则才是重定向
		host, meta, marked := "", "", false
		for _, n := range rw.Nodes {
			if c, ok := n.(*conf.Comment); ok {
				if rest, ok := strings.CutPrefix(strings.TrimSpace(c.Text), "ace:"+redirectMeta+" "); ok {
					meta, marked = rest, true
				}
				continue
			}
			d, ok := n.(*conf.Directive)
			if !ok {
				continue
			}
			switch {
			case strings.EqualFold(d.Name, "RewriteCond"):
				host = ""
				if m := hostCondPattern.FindStringSubmatch(d.Arg(0)); m != nil {
					host = strings.ReplaceAll(m[1], `\.`, ".")
				}
			case strings.EqualFold(d.Name, "RewriteRule"):
				m := redirectRulePattern.FindStringSubmatch(d.Arg(0))
				switch {
				case m == nil:
				case host != "":
					code, _ := strconv.Atoi(m[3])
					to, keepURI := types.CutRewriteTarget(m[2], "$1")
					add(meta, types.Redirect{Type: types.RedirectTypeHost, From: host, To: to, KeepURI: keepURI, StatusCode: code})
				case marked:
					code, _ := strconv.Atoi(m[3])
					to, keepURI := types.CutRewriteTarget(m[2], keepURISuffix)
					add(meta, types.Redirect{Type: types.RedirectTypeURL, From: types.UnquoteMeta(m[1]), To: to, KeepURI: keepURI, StatusCode: code})
				}
				host, meta, marked = "", "", false
			}
		}
	}

	sort.SliceStable(found, func(a, b int) bool { return found[a].index < found[b].index })
	for _, item := range found {
		v.RedirectRules = append(v.RedirectRules, item.redirect)
	}
}

func (v *baseVhost) buildRedirects(cfg *conf.Config) {
	for i, r := range v.RedirectRules {
		if r.Type == types.RedirectType404 {
			page := cfg.AddBlock("errorpage", "404")
			page.AddMeta(redirectMeta, strconv.Itoa(i))
			page.Add("url", r.To)
		}
	}
}

// addRedirectRules 主机名重定向须排在 URL 重定向前
func (v *baseVhost) addRedirectRules(rw *conf.Directive) {
	for _, typ := range []types.RedirectType{types.RedirectTypeHost, types.RedirectTypeURL} {
		for i, r := range v.RedirectRules {
			if r.Type != typ {
				continue
			}
			pattern, uri := "^(.*)$", "$1"
			if typ == types.RedirectTypeURL {
				pattern, uri = "^"+regexp.QuoteMeta(r.From)+"$", keepURISuffix
			}
			// 不保留 URI 时用 QSD 丢弃查询串
			to, flags := types.EscapeRewriteTarget(r.To), fmt.Sprintf("[R=%d,L,QSD]", r.Status())
			if r.KeepURI {
				to, flags = to+uri, fmt.Sprintf("[R=%d,L]", r.Status())
			}

			rw.AddMeta(redirectMeta, strconv.Itoa(i))
			if typ == types.RedirectTypeHost {
				rw.Add("RewriteCond", fmt.Sprintf("%%{HTTP_HOST} ^%s$ [NC]", strings.ReplaceAll(r.From, ".", `\.`)))
			}
			rw.Add("RewriteRule", pattern+" "+to+" "+flags)
		}
	}
}
