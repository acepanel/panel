package websitestat

import (
	"sync"

	ua "github.com/medama-io/go-useragent"
)

// uaParser 延迟构建，字典树常驻约 5 MB
var uaParser = sync.OnceValue(ua.NewParser)

// classifyUA 识别蜘蛛、浏览器与操作系统
func classifyUA(rawUA string) (spider, browser, os string) {
	if spider = spiderByKeyword(rawUA); spider != "" {
		return spider, "", ""
	}

	agent := uaParser().Parse(rawUA)
	if agent.IsBot() {
		return "Other", "", ""
	}

	return "", browserOf(agent), osOf(agent)
}

// browserOf 返回浏览器名称与主版本号
func browserOf(agent ua.UserAgent) string {
	name := string(agent.Browser())
	major := agent.BrowserVersionMajor()
	switch {
	case name == "":
		return "Other"
	case major == "":
		return name
	default:
		return name + " " + major
	}
}

func osOf(agent ua.UserAgent) string {
	if name := string(agent.OS()); name != "" {
		return name
	}
	return "Other"
}
