package disk

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"os/exec"
	"strconv"
	"strings"
	"time"

	"github.com/acepanel/panel/v3/pkg/shell"
)

// RAID 探测到的 RAID 配置
type RAID struct {
	Type        string           `json:"type"` // mdadm、megaraid、hpsa、adaptec
	Controllers []RAIDController `json:"controllers"`
	Arrays      []RAIDArray      `json:"arrays"`
}

type RAIDController struct {
	Model    string `json:"model"`
	Serial   string `json:"serial"`
	Firmware string `json:"firmware"`
	Cache    string `json:"cache_size"`
}

type RAIDArray struct {
	Name          string       `json:"name"`
	RaidLevel     string       `json:"raid_level"`
	Size          string       `json:"size"`
	State         string       `json:"state"`
	StripSize     string       `json:"strip_size"`
	ActiveDevices int          `json:"active_devices"`
	TotalDevices  int          `json:"total_devices"`
	RebuildPct    string       `json:"rebuild_pct,omitempty"`
	Devices       []RAIDDevice `json:"devices"`
}

// RAIDDevice RAID 物理磁盘信息
type RAIDDevice struct {
	Name   string `json:"name"`
	Slot   string `json:"slot"`
	Size   string `json:"size"`
	State  string `json:"state"`
	Model  string `json:"model"`
	Serial string `json:"serial"`
}

// DetectRAID 返回首个探测到的 RAID 配置
func DetectRAID(ctx context.Context) *RAID {
	for _, detect := range []func(context.Context) *RAID{detectMdadm, detectMegaRAID, detectHPSA, detectAdaptec} {
		if raid := detect(ctx); raid != nil {
			return raid
		}
	}

	return nil
}

func detectMdadm(ctx context.Context) *RAID {
	mdstat, err := os.ReadFile("/proc/mdstat")
	if err != nil {
		return nil
	}
	names := parseMdstat(string(mdstat))
	if len(names) == 0 {
		return nil
	}

	var arrays []RAIDArray
	for _, name := range names {
		detail, _ := shell.ExecfWithTimeout(ctx, 10*time.Second, "mdadm --detail '/dev/%s' 2>/dev/null", name)
		if detail == "" {
			continue
		}
		arrays = append(arrays, parseMdadm(name, detail))
	}

	return &RAID{
		Type:        "mdadm",
		Controllers: []RAIDController{},
		Arrays:      arrays,
	}
}

// parseMdstat 提取 mdstat 中的阵列名
func parseMdstat(mdstat string) []string {
	var names []string
	for line := range strings.SplitSeq(mdstat, "\n") {
		// Personalities 行与阵列行格式相同
		if name, _, ok := strings.Cut(strings.TrimSpace(line), " : "); ok && name != "Personalities" {
			names = append(names, name)
		}
	}

	return names
}

// parseMdadm 解析 mdadm 详情输出
func parseMdadm(name, detail string) RAIDArray {
	arr := RAIDArray{Name: name}

	// 表头之后是磁盘列表
	inDevSection := false
	for line := range strings.SplitSeq(detail, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasPrefix(line, "Number") && strings.Contains(line, "RaidDevice") {
			inDevSection = true
			continue
		}

		if inDevSection {
			// 设备路径在末列，removed 槽位缺此列
			if fields := strings.Fields(line); len(fields) >= 6 {
				arr.Devices = append(arr.Devices, RAIDDevice{
					Name:  fields[len(fields)-1],
					Slot:  fields[3],
					State: strings.Join(fields[4:len(fields)-1], " "),
				})
			}
			continue
		}

		if after, ok := strings.CutPrefix(line, "Raid Level :"); ok {
			arr.RaidLevel = strings.TrimSpace(after)
		} else if after, ok := strings.CutPrefix(line, "Array Size :"); ok {
			arr.Size = strings.TrimSpace(after)
		} else if after, ok := strings.CutPrefix(line, "State :"); ok {
			arr.State = strings.TrimSpace(after)
		} else if after, ok := strings.CutPrefix(line, "Active Devices :"); ok {
			_, _ = fmt.Sscanf(after, "%d", &arr.ActiveDevices)
		} else if after, ok := strings.CutPrefix(line, "Total Devices :"); ok {
			_, _ = fmt.Sscanf(after, "%d", &arr.TotalDevices)
		} else if after, ok := strings.CutPrefix(line, "Chunk Size :"); ok {
			arr.StripSize = strings.TrimSpace(after)
		} else if after, ok := strings.CutPrefix(line, "Rebuild Status :"); ok {
			arr.RebuildPct = strings.TrimSpace(after)
		}
	}

	return arr
}

func detectMegaRAID(ctx context.Context) *RAID {
	storcli := lookPath("storcli64", "storcli")
	if storcli == "" {
		return nil
	}

	output, err := shell.ExecfWithTimeout(ctx, 30*time.Second, "%s /cALL show all J", storcli)
	if err != nil || output == "" {
		return nil
	}

	controllers, arrays := parseMegaRAID(output)
	if len(controllers) == 0 && len(arrays) == 0 {
		return nil
	}

	return &RAID{
		Type:        "megaraid",
		Controllers: controllers,
		Arrays:      arrays,
	}
}

// parseMegaRAID 解析 storcli 输出
func parseMegaRAID(output string) ([]RAIDController, []RAIDArray) {
	var data map[string]any
	if err := json.Unmarshal([]byte(output), &data); err != nil {
		return nil, nil
	}

	var controllers []RAIDController
	var arrays []RAIDArray

	ctrlList, _ := data["Controllers"].([]any)
	for _, ctrl := range ctrlList {
		ctrlMap, _ := ctrl.(map[string]any)
		respData, _ := ctrlMap["Response Data"].(map[string]any)
		if respData == nil {
			continue
		}

		if basics, ok := respData["Basics"].(map[string]any); ok {
			controllers = append(controllers, RAIDController{
				Model:    fmt.Sprintf("%v", basics["Model"]),
				Serial:   fmt.Sprintf("%v", basics["Serial Number"]),
				Firmware: fmt.Sprintf("%v", basics["FW Package Build"]),
			})
		}

		first := len(arrays)
		if vdList, ok := respData["VD LIST"].([]any); ok {
			for _, vd := range vdList {
				vdMap, _ := vd.(map[string]any)
				if vdMap == nil {
					continue
				}
				arrays = append(arrays, RAIDArray{
					Name:      fmt.Sprintf("%v", vdMap["DG/VD"]),
					RaidLevel: fmt.Sprintf("%v", vdMap["TYPE"]),
					Size:      fmt.Sprintf("%v", vdMap["Size"]),
					State:     fmt.Sprintf("%v", vdMap["State"]),
				})
			}
		}

		if pdList, ok := respData["PD LIST"].([]any); ok {
			for _, pd := range pdList {
				pdMap, _ := pd.(map[string]any)
				if pdMap == nil {
					continue
				}
				dev := RAIDDevice{
					Slot:   fmt.Sprintf("%v", pdMap["EID:Slt"]),
					Size:   fmt.Sprintf("%v", pdMap["Size"]),
					State:  fmt.Sprintf("%v", pdMap["State"]),
					Model:  fmt.Sprintf("%v", pdMap["Model"]),
					Serial: fmt.Sprintf("%v", pdMap["SN"]),
				}
				dg, ok := pdMap["DG"].(float64)
				if !ok {
					continue
				}
				// 物理盘按 DG 归入本控制器的阵列，同一 DG 可有多个 VD
				for i := first; i < len(arrays); i++ {
					if group, _, _ := strings.Cut(arrays[i].Name, "/"); group == strconv.Itoa(int(dg)) {
						arrays[i].Devices = append(arrays[i].Devices, dev)
					}
				}
			}
		}
	}

	return controllers, arrays
}

func detectHPSA(ctx context.Context) *RAID {
	ssacli := lookPath("ssacli", "hpssacli")
	if ssacli == "" {
		return nil
	}

	output, err := shell.ExecfWithTimeout(ctx, 30*time.Second, "%s ctrl all show config detail", ssacli)
	if err != nil || output == "" {
		return nil
	}

	controllers, arrays := parseHPSA(output)
	if len(controllers) == 0 && len(arrays) == 0 {
		return nil
	}

	return &RAID{
		Type:        "hpsa",
		Controllers: controllers,
		Arrays:      arrays,
	}
}

// parseHPSA 按缩进划分段落解析 ssacli 输出
func parseHPSA(output string) ([]RAIDController, []RAIDArray) {
	var controllers []RAIDController
	var arrays []RAIDArray

	var currentCtrl *RAIDController
	var currentArray *RAIDArray
	var currentDev *RAIDDevice
	// 控制器自身字段的缩进，更深的属于子段落
	ctrlFieldIndent, arrayIndent, devIndent := -1, 0, 0

	closeDev := func() {
		if currentDev != nil {
			currentArray.Devices = append(currentArray.Devices, *currentDev)
			currentDev = nil
		}
	}
	closeArray := func() {
		closeDev()
		if currentArray != nil {
			arrays = append(arrays, *currentArray)
			currentArray = nil
		}
	}

	for line := range strings.SplitSeq(output, "\n") {
		trimmed := strings.TrimSpace(line)
		if trimmed == "" {
			continue
		}
		indent := len(line) - len(strings.TrimLeft(line, " \t"))
		if currentDev != nil && indent <= devIndent {
			closeDev()
		}
		if currentArray != nil && indent <= arrayIndent {
			closeArray()
		}

		switch {
		case strings.Contains(trimmed, "Smart Array") || strings.Contains(trimmed, "Smart HBA"):
			closeArray()
			if currentCtrl != nil {
				controllers = append(controllers, *currentCtrl)
			}
			currentCtrl = &RAIDController{Model: trimmed}
			ctrlFieldIndent = -1
		case strings.HasPrefix(trimmed, "Array:") || (strings.HasPrefix(trimmed, "array") && strings.Contains(trimmed, "Array")):
			closeArray()
			currentArray = &RAIDArray{Name: trimmed}
			arrayIndent = indent
		// 带括号的是 Mirror Group 成员摘要，不是详情段
		case currentArray != nil && strings.HasPrefix(trimmed, "physicaldrive") && !strings.Contains(trimmed, "("):
			closeDev()
			currentDev = &RAIDDevice{Name: trimmed}
			devIndent = indent
		case currentDev != nil:
			if strings.HasPrefix(trimmed, "Port:") || strings.HasPrefix(trimmed, "Bay:") {
				currentDev.Slot = colonValue(trimmed)
			} else if after, ok := strings.CutPrefix(trimmed, "Size:"); ok {
				currentDev.Size = strings.TrimSpace(after)
			} else if after, ok := strings.CutPrefix(trimmed, "Status:"); ok {
				currentDev.State = strings.TrimSpace(after)
			} else if after, ok := strings.CutPrefix(trimmed, "Model:"); ok {
				currentDev.Model = strings.TrimSpace(after)
			} else if after, ok := strings.CutPrefix(trimmed, "Serial Number:"); ok {
				currentDev.Serial = strings.TrimSpace(after)
			}
		case currentArray != nil:
			if after, ok := strings.CutPrefix(trimmed, "Fault Tolerance:"); ok {
				currentArray.RaidLevel = strings.TrimSpace(after)
			} else if after, ok := strings.CutPrefix(trimmed, "Size:"); ok {
				currentArray.Size = strings.TrimSpace(after)
			} else if after, ok := strings.CutPrefix(trimmed, "Status:"); ok {
				currentArray.State = strings.TrimSpace(after)
			} else if after, ok := strings.CutPrefix(trimmed, "Strip Size:"); ok {
				currentArray.StripSize = strings.TrimSpace(after)
			}
		case currentCtrl != nil:
			if ctrlFieldIndent < 0 {
				ctrlFieldIndent = indent
			}
			if indent == ctrlFieldIndent {
				if after, ok := strings.CutPrefix(trimmed, "Serial Number:"); ok {
					currentCtrl.Serial = strings.TrimSpace(after)
				} else if after, ok := strings.CutPrefix(trimmed, "Firmware Version:"); ok {
					currentCtrl.Firmware = strings.TrimSpace(after)
				} else if strings.HasPrefix(trimmed, "Cache Board Present:") || strings.HasPrefix(trimmed, "Total Cache Size:") {
					currentCtrl.Cache = colonValue(trimmed)
				}
			}
		}
	}

	closeArray()
	if currentCtrl != nil {
		controllers = append(controllers, *currentCtrl)
	}

	return controllers, arrays
}

func detectAdaptec(ctx context.Context) *RAID {
	if lookPath("arcconf") == "" {
		return nil
	}

	output, err := shell.ExecfWithTimeout(ctx, 30*time.Second, "arcconf GETCONFIG 1")
	if err != nil || output == "" {
		return nil
	}

	controllers, arrays := parseAdaptec(output)
	if len(controllers) == 0 && len(arrays) == 0 {
		return nil
	}

	return &RAID{
		Type:        "adaptec",
		Controllers: controllers,
		Arrays:      arrays,
	}
}

// parseAdaptec 解析 arcconf 输出
func parseAdaptec(output string) ([]RAIDController, []RAIDArray) {
	var controllers []RAIDController
	var arrays []RAIDArray

	var currentCtrl *RAIDController
	var currentArray *RAIDArray
	var currentDev *RAIDDevice
	inLogicalDev := false
	inPhysicalDev := false

	for line := range strings.SplitSeq(output, "\n") {
		trimmed := strings.TrimSpace(line)

		if strings.Contains(trimmed, "Controller Model") {
			currentCtrl = &RAIDController{Model: colonValue(trimmed)}
		}
		if currentCtrl != nil {
			if strings.Contains(trimmed, "Controller Serial Number") {
				currentCtrl.Serial = colonValue(trimmed)
			} else if strings.Contains(trimmed, "Firmware") && strings.Contains(trimmed, "Version") {
				currentCtrl.Firmware = colonValue(trimmed)
			}
		}

		if strings.HasPrefix(trimmed, "Logical Device number") || strings.HasPrefix(trimmed, "Logical device number") {
			if currentArray != nil {
				if currentDev != nil {
					currentArray.Devices = append(currentArray.Devices, *currentDev)
					currentDev = nil
				}
				arrays = append(arrays, *currentArray)
			}
			currentArray = &RAIDArray{Name: trimmed}
			inLogicalDev = true
			inPhysicalDev = false
			continue
		}

		if inLogicalDev && currentArray != nil {
			switch {
			case strings.HasPrefix(trimmed, "RAID level"):
				currentArray.RaidLevel = colonValue(trimmed)
			case strings.HasPrefix(trimmed, "Size"):
				currentArray.Size = colonValue(trimmed)
			case strings.HasPrefix(trimmed, "Status of Logical Device"), strings.HasPrefix(trimmed, "Status of logical device"):
				currentArray.State = colonValue(trimmed)
			case strings.HasPrefix(trimmed, "Stripe-unit size"), strings.HasPrefix(trimmed, "Stripe-size"), strings.HasPrefix(trimmed, "Strip Size"):
				currentArray.StripSize = colonValue(trimmed)
			}
		}

		// 物理设备以 "Device #" 行开头，段落标题不算
		if strings.Contains(trimmed, "Device #") {
			if currentDev != nil && currentArray != nil {
				currentArray.Devices = append(currentArray.Devices, *currentDev)
			}
			currentDev = &RAIDDevice{Name: trimmed}
			inLogicalDev = false
			inPhysicalDev = true
		}

		if inPhysicalDev && currentDev != nil {
			switch {
			case strings.HasPrefix(trimmed, "State"):
				currentDev.State = colonValue(trimmed)
			case strings.HasPrefix(trimmed, "Size"):
				currentDev.Size = colonValue(trimmed)
			case strings.HasPrefix(trimmed, "Model"):
				currentDev.Model = colonValue(trimmed)
			case strings.HasPrefix(trimmed, "Serial number"), strings.HasPrefix(trimmed, "Serial Number"):
				currentDev.Serial = colonValue(trimmed)
			case strings.HasPrefix(trimmed, "Reported Channel,Device"):
				// 字段名自带冒号，按 " : " 分隔
				_, slot, _ := strings.Cut(trimmed, " : ")
				currentDev.Slot = strings.TrimSpace(slot)
			}
		}
	}

	if currentDev != nil && currentArray != nil {
		currentArray.Devices = append(currentArray.Devices, *currentDev)
	}
	if currentArray != nil {
		arrays = append(arrays, *currentArray)
	}
	if currentCtrl != nil {
		controllers = append(controllers, *currentCtrl)
	}

	return controllers, arrays
}

// lookPath 返回 names 中首个已安装的命令
func lookPath(names ...string) string {
	for _, name := range names {
		if _, err := exec.LookPath(name); err == nil {
			return name
		}
	}

	return ""
}

// colonValue 返回首个冒号后的值
func colonValue(line string) string {
	_, value, _ := strings.Cut(line, ":")
	return strings.TrimSpace(value)
}
