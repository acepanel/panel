package websitestat

import "strings"

// spiderDefs 已知蜘蛛，按顺序匹配
var spiderDefs = []spiderDef{
	{"googlebot", "Googlebot"},
	{"bingbot", "Bingbot"},
	{"baiduspider", "Baiduspider"},
	{"yandexbot", "YandexBot"},
	{"sogou", "Sogou"},
	{"360spider", "360Spider"},
	{"bytespider", "Bytespider"},
	{"gptbot", "GPTBot"},
	{"claudebot", "ClaudeBot"},
	{"ahrefsbot", "AhrefsBot"},
	{"semrushbot", "SemrushBot"},
	{"dotbot", "DotBot"},
	{"mj12bot", "MJ12Bot"},
	{"petalbot", "PetalBot"},
	{"applebot", "Applebot"},
	{"duckduckbot", "DuckDuckBot"},
	{"slurp", "Slurp"},
	{"ia_archiver", "Alexa"},
	{"facebookexternalhit", "Facebook"},
	{"twitterbot", "Twitterbot"},
	{"rogerbot", "Rogerbot"},
	{"linkedinbot", "LinkedInBot"},
	{"embedly", "Embedly"},
	{"quora link preview", "Quora"},
	{"showyoubot", "ShowyouBot"},
	{"outbrain", "Outbrain"},
	{"pinterest", "Pinterest"},
	{"slackbot", "Slackbot"},
	{"vkshare", "VKShare"},
	{"w3c_validator", "W3CValidator"},
	{"redditbot", "Redditbot"},
	{"scrapy", "Scrapy"},
	{"curl", "cURL"},
	{"wget", "Wget"},
}

// spiderDef UA 关键词与展示名称
type spiderDef struct {
	keyword string
	name    string
}

// spiderByKeyword 按关键词识别蜘蛛名称
func spiderByKeyword(ua string) string {
	lower := strings.ToLower(ua)
	for _, def := range spiderDefs {
		if strings.Contains(lower, def.keyword) {
			return def.name
		}
	}

	return ""
}
