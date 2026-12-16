package rocketmq

type ConfigTune struct {
	BrokerName          string `form:"broker_name" json:"broker_name"`
	ListenPort          string `form:"listen_port" json:"listen_port" validate:"number && min:1 && max:65535"`
	NamesrvAddr         string `form:"namesrv_addr" json:"namesrv_addr"`
	BrokerRole          string `form:"broker_role" json:"broker_role" validate:"in:ASYNC_MASTER,SYNC_MASTER,SLAVE"`
	FlushDiskType       string `form:"flush_disk_type" json:"flush_disk_type" validate:"in:ASYNC_FLUSH,SYNC_FLUSH"`
	StorePathRootDir    string `form:"store_path_root_dir" json:"store_path_root_dir" validate:"unix_path"`
	StorePathCommitLog  string `form:"store_path_commit_log" json:"store_path_commit_log" validate:"unix_path"`
	MaxMessageSize      string `form:"max_message_size" json:"max_message_size" validate:"number"`
	NamesrvHeapInitSize string `form:"namesrv_heap_init_size" json:"namesrv_heap_init_size"` // 对应 -Xms
	NamesrvHeapMaxSize  string `form:"namesrv_heap_max_size" json:"namesrv_heap_max_size"`   // 对应 -Xmx
	BrokerHeapInitSize  string `form:"broker_heap_init_size" json:"broker_heap_init_size"`   // 对应 -Xms
	BrokerHeapMaxSize   string `form:"broker_heap_max_size" json:"broker_heap_max_size"`     // 对应 -Xmx
}
