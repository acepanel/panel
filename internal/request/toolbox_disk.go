package request

type ToolboxDiskDevice struct {
	Device string `form:"device" json:"device" validate:"required"`
}

type ToolboxDiskMount struct {
	Device      string `form:"device" json:"device" validate:"required"`
	Path        string `form:"path" json:"path" validate:"required && unix_path"`
	WriteFstab  bool   `form:"write_fstab" json:"write_fstab"`
	MountOption string `form:"mount_option" json:"mount_option"`
}

type ToolboxDiskUmount struct {
	Path string `form:"path" json:"path" validate:"required && unix_path"`
}

type ToolboxDiskFormat struct {
	Device string `form:"device" json:"device" validate:"required"`
	FsType string `form:"fs_type" json:"fs_type" validate:"required && in:ext4,ext3,xfs,btrfs"`
}

type ToolboxDiskVG struct {
	Name    string   `form:"name" json:"name" validate:"required"`
	Devices []string `form:"devices" json:"devices" validate:"required && unique"`
}

type ToolboxDiskLV struct {
	Name   string `form:"name" json:"name" validate:"required"`
	VGName string `form:"vg_name" json:"vg_name" validate:"required"`
	Size   int    `form:"size" json:"size" validate:"required && min:1"`
}

type ToolboxDiskVGName struct {
	Name string `form:"name" json:"name" validate:"required"`
}

type ToolboxDiskLVPath struct {
	Path string `form:"path" json:"path" validate:"required && unix_path"`
}

type ToolboxDiskExtendLV struct {
	Path   string `form:"path" json:"path" validate:"required && unix_path"`
	Size   int    `form:"size" json:"size" validate:"required && min:1"`
	Resize bool   `form:"resize" json:"resize"`
}

type ToolboxDiskInit struct {
	Device string `form:"device" json:"device" validate:"required"`
	FsType string `form:"fs_type" json:"fs_type" validate:"required && in:ext4,ext3,xfs,btrfs"`
}

type ToolboxDiskFstab struct {
	Device     string `form:"device" json:"device" validate:"required"`
	MountPoint string `form:"mount_point" json:"mount_point" validate:"required_unless:FsType,swap && unix_path"`
	FsType     string `form:"fs_type" json:"fs_type" validate:"required"`
	Options    string `form:"options" json:"options"`
}

type ToolboxDiskFstabUpdate struct {
	ToolboxDiskFstab
	OldDevice     string `form:"old_device" json:"old_device" validate:"required"`
	OldMountPoint string `form:"old_mount_point" json:"old_mount_point" validate:"required"`
}

type ToolboxDiskFstabDelete struct {
	Device     string `form:"device" json:"device" validate:"required"`
	MountPoint string `form:"mount_point" json:"mount_point" validate:"required"`
}
