package prometheus

type ConfigTune struct {
	ScrapeInterval     string `form:"scrape_interval" json:"scrape_interval"`
	EvaluationInterval string `form:"evaluation_interval" json:"evaluation_interval"`
	ScrapeTimeout      string `form:"scrape_timeout" json:"scrape_timeout"`
}

type Exporter struct {
	Name        string `json:"name"`
	Slug        string `json:"slug"`
	Description string `json:"description"`
	Installed   bool   `json:"installed"`
	Running     bool   `json:"running"`
	HasConfig   bool   `json:"has_config"`
}

type ExporterSlug struct {
	Slug string `form:"slug" json:"slug" validate:"required"`
}

type ExporterConfig struct {
	Config string `form:"config" json:"config" validate:"required"`
}
