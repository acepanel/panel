package service

import (
	"cmp"
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/chix/v2"
	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/pkg/disk"
	"github.com/acepanel/panel/v3/pkg/shell"
)

type ToolboxDiskService struct {
	t   *gotext.Locale
	log *slog.Logger
}

func NewToolboxDiskService(t *gotext.Locale, log *slog.Logger) *ToolboxDiskService {
	return &ToolboxDiskService{
		t:   t,
		log: log,
	}
}

func (s *ToolboxDiskService) List(w http.ResponseWriter, r *http.Request) {
	disks, err := disk.BlockDevices(r.Context())
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get disk list: %v", err))
		return
	}
	usages := disk.Usages(r.Context())

	s.log.Info(s.t.Get("disk list viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())))
	Success(w, chix.M{
		"disks": disks,
		"df":    usages,
	})
}

func (s *ToolboxDiskService) GetPartitions(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskDevice](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	output, err := shell.Execf(r.Context(), "lsblk -J -b -o NAME,SIZE,TYPE,MOUNTPOINT,FSTYPE,UUID,LABEL '/dev/%s'", req.Device)
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get partitions: %v", err))
		return
	}

	s.log.Info(s.t.Get("partition list viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device))
	Success(w, output)
}

func (s *ToolboxDiskService) Mount(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskMount](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	// 挂载与写入 fstab 须整体完成，不随请求取消
	ctx := context.WithoutCancel(r.Context())

	if req.WriteFstab {
		uuid, err := shell.Execf(ctx, "blkid -s UUID -o value '/dev/%s'", req.Device)
		if err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("failed to get partition UUID: %v", err))
			return
		}
		if uuid == "" {
			Error(w, http.StatusInternalServerError, s.t.Get("partition has no UUID"))
			return
		}
		fsType, err := shell.Execf(ctx, "blkid -s TYPE -o value '/dev/%s'", req.Device)
		if err != nil {
			Error(w, http.StatusInternalServerError, s.t.Get("failed to get filesystem type: %v", err))
			return
		}
		if err = s.saveFstab(ctx, nil, &request.ToolboxDiskFstab{
			Device: "UUID=" + uuid, MountPoint: req.Path, FsType: cmp.Or(fsType, "auto"), Options: req.MountOption,
		}); err != nil {
			Error(w, http.StatusInternalServerError, "%v", err)
			return
		}
	} else if err = s.mount(ctx, req.Path, "/dev/"+req.Device); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("partition mounted"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device), slog.String("path", req.Path), slog.Bool("write_fstab", req.WriteFstab), slog.String("mount_option", req.MountOption))
	Success(w, nil)
}

func (s *ToolboxDiskService) Umount(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskUmount](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if _, err = shell.Execf(r.Context(), "umount '%s'", req.Path); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to umount partition: %v", err))
		return
	}

	s.log.Warn(s.t.Get("partition unmounted"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path))
	Success(w, nil)
}

func (s *ToolboxDiskService) Format(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskFormat](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	formatCmd := s.mkfsCommand(req.FsType, "/dev/"+req.Device)
	if formatCmd == "" {
		Error(w, http.StatusUnprocessableEntity, s.t.Get("unsupported filesystem type: %s", req.FsType))
		return
	}

	// mkfs 中断会损坏分区，不随请求取消
	if _, err = shell.Exec(context.WithoutCancel(r.Context()), formatCmd); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to format partition: %v", err))
		return
	}

	s.log.Warn(s.t.Get("partition formatted"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device), slog.String("fs_type", req.FsType))
	Success(w, nil)
}

// Init 清空磁盘分区，创建单个分区并格式化
func (s *ToolboxDiskService) Init(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskInit](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	device := "/dev/" + req.Device
	partDevice := disk.PartitionName(device, 1)

	formatCmd := s.mkfsCommand(req.FsType, partDevice)
	if formatCmd == "" {
		Error(w, http.StatusUnprocessableEntity, s.t.Get("unsupported filesystem type: %s", req.FsType))
		return
	}

	// 擦除、分区、格式化须整体完成，不随请求取消
	ctx := context.WithoutCancel(r.Context())

	if _, err = shell.Execf(ctx, "test -b '%s'", device); err != nil {
		Error(w, http.StatusBadRequest, s.t.Get("device not found: %s", device))
		return
	}

	mountInfo, _ := shell.Execf(ctx, "lsblk -no MOUNTPOINT '%s' 2>/dev/null", device)
	if slices.Contains(strings.Fields(mountInfo), "/") {
		Error(w, http.StatusBadRequest, s.t.Get("cannot initialize system disk"))
		return
	}

	_, _ = shell.Execf(ctx, "umount '%s'* 2>/dev/null || true", device)

	if _, err = shell.Execf(ctx, "wipefs -a '%s'", device); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to wipe disk: %v", err))
		return
	}

	// 创建 GPT 分区表和占满磁盘的单个分区
	if _, err = shell.Execf(ctx, `printf 'label: gpt\ntype=linux\n' | sfdisk '%s'`, device); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to create partition: %v", err))
		return
	}

	// 等待内核更新分区表
	_, _ = shell.Execf(ctx, "partprobe '%s' 2>/dev/null || true", device)
	time.Sleep(time.Second)

	if _, err = shell.Exec(ctx, formatCmd); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to format partition: %v", err))
		return
	}

	s.log.Warn(s.t.Get("disk initialized"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device), slog.String("partition", partDevice), slog.String("fs_type", req.FsType))
	Success(w, nil)
}

func (s *ToolboxDiskService) GetLVMInfo(w http.ResponseWriter, r *http.Request) {
	info := disk.LVM(r.Context())

	s.log.Info(s.t.Get("lvm info viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())))
	Success(w, info)
}

func (s *ToolboxDiskService) CreatePV(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskDevice](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if _, err = shell.Execf(r.Context(), "pvcreate '/dev/%s'", req.Device); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to create physical volume: %v", err))
		return
	}

	s.log.Info(s.t.Get("physical volume created"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device))
	Success(w, nil)
}

func (s *ToolboxDiskService) CreateVG(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskVG](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	var deviceArgs []string
	for _, dev := range req.Devices {
		deviceArgs = append(deviceArgs, fmt.Sprintf("'%s'", dev))
	}

	if _, err = shell.Execf(r.Context(), "vgcreate '%s' %s", req.Name, strings.Join(deviceArgs, " ")); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to create volume group: %v", err))
		return
	}

	s.log.Info(s.t.Get("volume group created"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("name", req.Name), slog.Any("devices", req.Devices))
	Success(w, nil)
}

func (s *ToolboxDiskService) CreateLV(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskLV](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if req.Size <= 0 {
		Error(w, http.StatusUnprocessableEntity, s.t.Get("invalid logical volume size"))
		return
	}

	if _, err = shell.Execf(r.Context(), "lvcreate -L '%dG' -n '%s' '%s'", req.Size, req.Name, req.VGName); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to create logical volume: %v", err))
		return
	}

	s.log.Info(s.t.Get("logical volume created"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("name", req.Name), slog.String("vg_name", req.VGName), slog.Int("size_gb", req.Size))
	Success(w, nil)
}

func (s *ToolboxDiskService) RemovePV(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskDevice](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if _, err = shell.Execf(r.Context(), "pvremove '%s'", req.Device); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to remove physical volume: %v", err))
		return
	}

	s.log.Warn(s.t.Get("physical volume deleted"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device))
	Success(w, nil)
}

func (s *ToolboxDiskService) RemoveVG(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskVGName](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if _, err = shell.Execf(r.Context(), "vgremove -f '%s'", req.Name); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to remove volume group: %v", err))
		return
	}

	s.log.Warn(s.t.Get("volume group deleted"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("name", req.Name))
	Success(w, nil)
}

func (s *ToolboxDiskService) RemoveLV(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskLVPath](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if _, err = shell.Execf(r.Context(), "lvremove -f '%s'", req.Path); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to remove logical volume: %v", err))
		return
	}

	s.log.Warn(s.t.Get("logical volume deleted"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path))
	Success(w, nil)
}

func (s *ToolboxDiskService) ExtendLV(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskExtendLV](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if req.Size <= 0 {
		Error(w, http.StatusUnprocessableEntity, s.t.Get("invalid size"))
		return
	}

	// 扩容与扩展文件系统须整体完成，不随请求取消
	ctx := context.WithoutCancel(r.Context())

	if _, err = shell.Execf(ctx, "lvextend -L +%dG '%s'", req.Size, req.Path); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to extend logical volume: %v", err))
		return
	}

	if req.Resize {
		fsType, _ := shell.Execf(ctx, "blkid -o value -s TYPE '%s'", req.Path)
		fsType = strings.TrimSpace(fsType)

		switch fsType {
		case "ext4", "ext3":
			if _, err = shell.Execf(ctx, "resize2fs '%s'", req.Path); err != nil {
				Error(w, http.StatusInternalServerError, s.t.Get("failed to resize filesystem: %v", err))
				return
			}
		case "xfs":
			// XFS 须挂载后才能扩展
			mountPoint, _ := shell.Execf(ctx, "findmnt -n -o TARGET '%s'", req.Path)
			mountPoint = strings.TrimSpace(mountPoint)
			if mountPoint == "" {
				Error(w, http.StatusInternalServerError, s.t.Get("xfs filesystem is not mounted, logical volume has been extended but filesystem was not resized"))
				return
			}
			if _, err = shell.Execf(ctx, "xfs_growfs '%s'", mountPoint); err != nil {
				Error(w, http.StatusInternalServerError, s.t.Get("failed to resize filesystem: %v", err))
				return
			}
		case "btrfs":
			// btrfs 须挂载后才能扩展
			mountPoint, _ := shell.Execf(ctx, "findmnt -n -o TARGET '%s'", req.Path)
			mountPoint = strings.TrimSpace(mountPoint)
			if mountPoint == "" {
				Error(w, http.StatusInternalServerError, s.t.Get("btrfs filesystem is not mounted, logical volume has been extended but filesystem was not resized"))
				return
			}
			if _, err = shell.Execf(ctx, "btrfs filesystem resize max '%s'", mountPoint); err != nil {
				Error(w, http.StatusInternalServerError, s.t.Get("failed to resize filesystem: %v", err))
				return
			}
		}
	}

	s.log.Info(s.t.Get("logical volume extended"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("path", req.Path), slog.Int("size_gb", req.Size), slog.Bool("resize", req.Resize))
	Success(w, nil)
}

func (s *ToolboxDiskService) GetFstab(w http.ResponseWriter, r *http.Request) {
	content, err := disk.ReadFstab()
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to read fstab: %v", err))
		return
	}

	s.log.Info(s.t.Get("fstab list viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())))
	Success(w, disk.ParseFstab(content))
}

func (s *ToolboxDiskService) CreateFstab(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskFstab](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if err = s.saveFstab(context.WithoutCancel(r.Context()), nil, req); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("fstab entry created"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device), slog.String("mount_point", req.MountPoint))
	Success(w, nil)
}

func (s *ToolboxDiskService) UpdateFstab(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskFstabUpdate](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	content, err := disk.ReadFstab()
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to read fstab: %v", err))
		return
	}
	old, ok := lo.Find(disk.ParseFstab(content), func(item disk.FstabEntry) bool {
		return item.Device == req.OldDevice && item.MountPoint == req.OldMountPoint
	})
	if !ok {
		Error(w, http.StatusNotFound, s.t.Get("fstab entry does not exist"))
		return
	}

	if err = s.saveFstab(context.WithoutCancel(r.Context()), &old, &req.ToolboxDiskFstab); err != nil {
		Error(w, http.StatusInternalServerError, "%v", err)
		return
	}

	s.log.Info(s.t.Get("fstab entry updated"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device), slog.String("mount_point", req.MountPoint))
	Success(w, nil)
}

func (s *ToolboxDiskService) DeleteFstab(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskFstabDelete](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	if req.MountPoint == "/" {
		Error(w, http.StatusBadRequest, s.t.Get("cannot delete root mount point"))
		return
	}

	content, err := disk.ReadFstab()
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to read fstab: %v", err))
		return
	}
	content = disk.EditFstab(content, &disk.FstabEntry{Device: req.Device, MountPoint: req.MountPoint}, nil)
	if err = disk.WriteFstab(context.WithoutCancel(r.Context()), content); err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to delete fstab entry: %v", err))
		return
	}

	s.log.Warn(s.t.Get("fstab entry deleted"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device), slog.String("mount_point", req.MountPoint))
	Success(w, nil)
}

// GetSmartDisks 获取支持 SMART 的磁盘列表
func (s *ToolboxDiskService) GetSmartDisks(w http.ResponseWriter, r *http.Request) {
	if !disk.SMARTInstalled() {
		Success(w, chix.M{
			"available": false,
			"message":   s.t.Get("smartmontools is not installed, please install it first (e.g., apt install smartmontools or dnf install smartmontools)"),
			"disks":     []any{},
		})
		return
	}

	disks, err := disk.SMARTDisks(r.Context())
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to parse smartctl output: %v", err))
		return
	}

	Success(w, chix.M{
		"available": true,
		"message":   "",
		"disks":     disks,
	})
}

func (s *ToolboxDiskService) GetSmartInfo(w http.ResponseWriter, r *http.Request) {
	req, err := Bind[request.ToolboxDiskDevice](r)
	if err != nil {
		Error(w, http.StatusUnprocessableEntity, "%v", err)
		return
	}

	info, err := disk.SMARTInfo(r.Context(), req.Device)
	if err != nil {
		Error(w, http.StatusInternalServerError, s.t.Get("failed to get SMART info for device %s", req.Device))
		return
	}

	s.log.Info(s.t.Get("smart info viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())), slog.String("device", req.Device))
	Success(w, info)
}

func (s *ToolboxDiskService) GetRaidInfo(w http.ResponseWriter, r *http.Request) {
	info := chix.M{
		"available":   false,
		"message":     s.t.Get("no RAID configuration detected"),
		"type":        "",
		"controllers": []any{},
		"arrays":      []any{},
	}
	if raid := disk.DetectRAID(r.Context()); raid != nil {
		info = chix.M{
			"available":   true,
			"message":     "",
			"type":        raid.Type,
			"controllers": raid.Controllers,
			"arrays":      raid.Arrays,
		}
	}

	s.log.Info(s.t.Get("raid info viewed"), slog.String("type", biz.OperationTypeToolbox), slog.Uint64("operator_id", biz.OperatorID(r.Context())))
	Success(w, info)
}

// saveFstab 写入条目并立即挂载，失败时还原，免得下次开机卡在挂载上；old 为 nil 时新增
func (s *ToolboxDiskService) saveFstab(ctx context.Context, old *disk.FstabEntry, req *request.ToolboxDiskFstab) error {
	entry := &disk.FstabEntry{Device: req.Device, MountPoint: req.MountPoint, FsType: req.FsType, Options: cmp.Or(req.Options, "defaults")}
	if old != nil {
		entry.Dump, entry.Pass = old.Dump, old.Pass
	} else if strings.HasPrefix(entry.FsType, "ext") {
		entry.Pass = "2"
	}
	if entry.FsType == "swap" {
		entry.MountPoint = "none"
	} else {
		entry.MountPoint = filepath.Clean(entry.MountPoint)
	}

	content, err := disk.ReadFstab()
	if err != nil {
		return errors.New(s.t.Get("failed to read fstab: %v", err))
	}
	if entry.FsType != "swap" && lo.ContainsBy(disk.ParseFstab(content), func(item disk.FstabEntry) bool {
		return (old == nil || item != *old) && item.MountPoint == entry.MountPoint
	}) {
		return errors.New(s.t.Get("mount point %s already exists in fstab", entry.MountPoint))
	}

	mounted := old != nil && s.mounted(ctx, old.MountPoint)
	if err = disk.WriteFstab(ctx, disk.EditFstab(content, old, entry)); err == nil {
		err = s.applyFstab(ctx, old, entry)
	}
	if err == nil {
		return nil
	}

	if restoreErr := disk.WriteFstab(ctx, content); restoreErr != nil {
		return errors.New(s.t.Get("failed to write fstab: %v", errors.Join(err, restoreErr)))
	}
	if mounted && !s.mounted(ctx, old.MountPoint) {
		err = errors.Join(err, s.mount(ctx, old.MountPoint, ""))
	}
	return err
}

// applyFstab 使 fstab 中的条目立即生效
func (s *ToolboxDiskService) applyFstab(ctx context.Context, old, entry *disk.FstabEntry) error {
	if entry.FsType == "swap" {
		_, err := shell.Execf(ctx, "swapon -a")
		return err
	}
	// 只改了选项时原地重新挂载，不影响正在使用的文件
	if _, err := shell.Execf(ctx, "findmnt -t '%s' --source '%s' --mountpoint '%s'", entry.FsType, entry.Device, entry.MountPoint); err == nil {
		_, err = shell.Execf(ctx, "mount -o remount '%s'", entry.MountPoint)
		return err
	}
	if old != nil && s.mounted(ctx, old.MountPoint) {
		if _, err := shell.Execf(ctx, "umount '%s'", old.MountPoint); err != nil {
			return errors.New(s.t.Get("failed to umount partition: %v", err))
		}
	}
	if s.mounted(ctx, entry.MountPoint) {
		return errors.New(s.t.Get("mount point %s is already in use", entry.MountPoint))
	}
	if slices.Contains(strings.Split(entry.Options, ","), "noauto") {
		return nil
	}
	if err := s.mount(ctx, entry.MountPoint, ""); err != nil {
		return err
	}
	// 带 nofail 时设备不存在也返回成功，磁盘已拔掉的旧条目仍可修改
	if (old == nil || old.Device != entry.Device) && !s.mounted(ctx, entry.MountPoint) {
		return errors.New(s.t.Get("failed to mount partition: %v", s.t.Get("device does not exist")))
	}
	return nil
}

func (s *ToolboxDiskService) mounted(ctx context.Context, path string) bool {
	_, err := shell.Execf(ctx, "findmnt --mountpoint '%s'", path)
	return err == nil
}

// mount device 为空时按 fstab 挂载
func (s *ToolboxDiskService) mount(ctx context.Context, path, device string) error {
	if _, err := shell.Execf(ctx, "mkdir -p '%s'", path); err != nil {
		return errors.New(s.t.Get("failed to create mount point: %v", err))
	}
	command := fmt.Sprintf("mount '%s'", path)
	if device != "" {
		command = fmt.Sprintf("mount '%s' '%s'", device, path)
	}
	// 网络存储连不上时会一直等待
	if _, err := shell.ExecfWithTimeout(ctx, time.Minute, "%s", command); err != nil {
		return errors.New(s.t.Get("failed to mount partition: %v", err))
	}
	return nil
}

// mkfsCommand 返回格式化命令，不支持的文件系统返回空串
func (s *ToolboxDiskService) mkfsCommand(fsType, device string) string {
	switch fsType {
	case "ext4", "ext3":
		return fmt.Sprintf("mkfs.%s -F '%s'", fsType, device)
	case "xfs", "btrfs":
		return fmt.Sprintf("mkfs.%s -f '%s'", fsType, device)
	default:
		return ""
	}
}
