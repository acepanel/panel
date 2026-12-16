package kafka

type ConfigTune struct {
	NodeID          string `form:"node_id" json:"node_id"`
	Listeners       string `form:"listeners" json:"listeners"`
	LogDirs         string `form:"log_dirs" json:"log_dirs"`
	NumPartitions   string `form:"num_partitions" json:"num_partitions"`
	RetentionHours  string `form:"retention_hours" json:"retention_hours"`
	LogSegmentBytes string `form:"log_segment_bytes" json:"log_segment_bytes"`
	HeapInitSize    string `form:"heap_init_size" json:"heap_init_size"`
	HeapMaxSize     string `form:"heap_max_size" json:"heap_max_size"`
}
