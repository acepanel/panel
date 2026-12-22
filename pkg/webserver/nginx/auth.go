package nginx

import (
	"regexp"
	"slices"
	"strings"

	"github.com/acepanel/panel/v3/pkg/webserver/conf"
	"github.com/acepanel/panel/v3/pkg/webserver/types"
)

const authConfName = "011-auth.conf"

const authOrigVarPrefix = "$ace_auth_orig_"

func parseAuthMaps(content string) []types.BasicAuth {
	cfg, err := Parse(content)
	if err != nil {
		return nil
	}
	var auths []types.BasicAuth
	for _, m := range cfg.Blocks("map") {
		if !strings.HasPrefix(m.Arg(1), authOrigVarPrefix) {
			continue
		}
		for _, d := range m.All() {
			if d.Arg(0) == "" {
				continue
			}
			if d.Name == "default" {
				auths = append(auths, types.BasicAuth{Path: "/", UserFile: d.Arg(0)})
			} else {
				auths = append(auths, types.BasicAuth{Path: authPatternPath(d.Name), UserFile: d.Arg(0)})
			}
		}
	}
	return auths
}

// generateAuthMaps 按改写后的路径取用户文件，未命中目录时取改写前的
func generateAuthMaps(siteName string, auths []types.BasicAuth) string {
	siteFile := ""
	var dirs []types.BasicAuth
	for _, auth := range auths {
		if auth.Path == "/" {
			siteFile = auth.UserFile
			continue
		}
		dirs = append(dirs, auth)
	}
	// map 取首个命中的正则，长路径须排在前面
	slices.SortStableFunc(dirs, func(a, b types.BasicAuth) int {
		return len(b.Path) - len(a.Path)
	})

	origVar, fileVar := authVar("orig", siteName), authVar("file", siteName)
	cfg := &conf.Config{}
	orig := cfg.AddBlock("map", "$uri", origVar)
	orig.Add("default", siteFile)
	file := cfg.AddBlock("map", "$uri", fileVar)
	file.Add("volatile")
	file.Add("default", origVar)
	for _, dir := range dirs {
		orig.Add(authPathPattern(dir.Path), dir.UserFile)
		file.Add(authPathPattern(dir.Path), dir.UserFile)
	}
	realm := cfg.AddBlock("map", fileVar, authVar("realm", siteName))
	realm.Add("volatile")
	realm.Add("default", "Restricted")
	realm.Add("", "off")
	return Export(cfg)
}

// authVar 返回站点专属的认证变量名
func authVar(kind, siteName string) string {
	return "$ace_auth_" + kind + "_" + types.SafeName(siteName)
}

// authPathPattern 把路径转为 map 正则
func authPathPattern(path string) string {
	return "~^" + regexp.QuoteMeta(path) + "(/|$)"
}

func authPatternPath(pattern string) string {
	path := strings.TrimPrefix(pattern, "~^")
	path = strings.TrimSuffix(path, "(/|$)")
	return strings.ReplaceAll(path, `\`, "")
}
