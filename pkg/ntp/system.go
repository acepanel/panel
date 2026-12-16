package ntp

import (
	"bufio"
	"context"
	"errors"
	"fmt"
	"regexp"
	"slices"
	"strings"

	"github.com/samber/lo"

	"github.com/acepanel/panel/v3/pkg/io"
	"github.com/acepanel/panel/v3/pkg/shell"
	"github.com/acepanel/panel/v3/pkg/systemctl"
)

type NTPServiceType string

const (
	ntpServiceTimesyncd NTPServiceType = "timesyncd"
	ntpServiceChrony    NTPServiceType = "chrony"
	ntpServiceUnknown   NTPServiceType = "unknown"
)

const timesyncdConfigPath = "/etc/systemd/timesyncd.conf"

// chronyConfigPaths 按优先级排列
var chronyConfigPaths = []string{
	"/etc/chrony.conf",
	"/etc/chrony/chrony.conf",
}

type SystemNTPConfig struct {
	ServiceType NTPServiceType `json:"service_type"`
	Servers     []string       `json:"servers"`
}

func GetSystemNTPConfig(ctx context.Context) (*SystemNTPConfig, error) {
	serviceType := detectNTPService(ctx)
	config := &SystemNTPConfig{
		ServiceType: serviceType,
		Servers:     []string{},
	}

	switch serviceType {
	case ntpServiceTimesyncd:
		servers, err := getTimesyncdServers()
		if err != nil {
			return config, err
		}
		config.Servers = servers
	case ntpServiceChrony:
		servers, err := getChronyServers()
		if err != nil {
			return config, err
		}
		config.Servers = servers
	case ntpServiceUnknown:
	}

	return config, nil
}

func SetSystemNTPServers(ctx context.Context, servers []string) error {
	serviceType := detectNTPService(ctx)

	switch serviceType {
	case ntpServiceTimesyncd:
		return setTimesyncdServers(ctx, servers)
	case ntpServiceChrony:
		return setChronyServers(ctx, servers)
	default:
		return errors.New("unsupported NTP service type")
	}
}

func detectNTPService(ctx context.Context) NTPServiceType {
	if _, err := shell.Execf(ctx, "systemctl is-active chronyd 2>/dev/null"); err == nil {
		return ntpServiceChrony
	}
	if _, err := shell.Execf(ctx, "systemctl is-active chrony 2>/dev/null"); err == nil {
		return ntpServiceChrony
	}

	if _, err := shell.Execf(ctx, "systemctl is-active systemd-timesyncd 2>/dev/null"); err == nil {
		return ntpServiceTimesyncd
	}

	if slices.ContainsFunc(chronyConfigPaths, io.Exists) {
		return ntpServiceChrony
	}
	if io.Exists(timesyncdConfigPath) {
		return ntpServiceTimesyncd
	}

	return ntpServiceUnknown
}

func getTimesyncdServers() ([]string, error) {
	if !io.Exists(timesyncdConfigPath) {
		return []string{}, nil
	}

	content, err := io.Read(timesyncdConfigPath)
	if err != nil {
		return nil, err
	}

	var servers []string
	scanner := bufio.NewScanner(strings.NewReader(content))
	ntpRegex := regexp.MustCompile(`^\s*NTP\s*=\s*(.+)$`)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if strings.HasPrefix(line, "#") {
			continue
		}
		if matches := ntpRegex.FindStringSubmatch(line); len(matches) > 1 {
			for server := range strings.FieldsSeq(matches[1]) {
				if server != "" {
					servers = append(servers, server)
				}
			}
		}
	}

	return servers, nil
}

func setTimesyncdServers(ctx context.Context, servers []string) error {
	var content string
	if io.Exists(timesyncdConfigPath) {
		var err error
		content, err = io.Read(timesyncdConfigPath)
		if err != nil {
			return err
		}
	}

	ntpLine := "NTP=" + strings.Join(servers, " ")

	hasTimeSection := strings.Contains(content, "[Time]")
	ntpRegex := regexp.MustCompile(`(?m)^\s*#?\s*NTP\s*=.*$`)

	switch {
	case ntpRegex.MatchString(content):
		content = ntpRegex.ReplaceAllString(content, ntpLine)
	case hasTimeSection:
		content = strings.Replace(content, "[Time]", "[Time]\n"+ntpLine, 1)
	default:
		if content != "" && !strings.HasSuffix(content, "\n") {
			content += "\n"
		}
		content += "[Time]\n" + ntpLine + "\n"
	}

	if err := io.Write(timesyncdConfigPath, content, 0644); err != nil {
		return err
	}

	_ = systemctl.Restart(ctx, "systemd-timesyncd")

	return nil
}

func getChronyServers() ([]string, error) {
	var configPath string
	for _, path := range chronyConfigPaths {
		if io.Exists(path) {
			configPath = path
			break
		}
	}

	if configPath == "" {
		return []string{}, nil
	}

	content, err := io.Read(configPath)
	if err != nil {
		return nil, err
	}

	var servers []string
	scanner := bufio.NewScanner(strings.NewReader(content))
	serverRegex := regexp.MustCompile(`^\s*(server|pool)\s+(\S+)`)

	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if strings.HasPrefix(line, "#") {
			continue
		}
		if matches := serverRegex.FindStringSubmatch(line); len(matches) > 2 {
			servers = append(servers, matches[2])
		}
	}

	return servers, nil
}

func setChronyServers(ctx context.Context, servers []string) error {
	var configPath string
	for _, path := range chronyConfigPaths {
		if io.Exists(path) {
			configPath = path
			break
		}
	}

	if configPath == "" {
		configPath = chronyConfigPaths[0]
	}

	var content string
	if io.Exists(configPath) {
		var err error
		content, err = io.Read(configPath)
		if err != nil {
			return err
		}
	}

	var newLines []string
	scanner := bufio.NewScanner(strings.NewReader(content))
	serverRegex := regexp.MustCompile(`^\s*(server|pool)\s+`)

	for scanner.Scan() {
		line := scanner.Text()
		if !serverRegex.MatchString(line) {
			newLines = append(newLines, line)
		}
	}

	serverLines := lo.Map(servers, func(server string, _ int) string {
		return fmt.Sprintf("server %s iburst", server)
	})

	newContent := strings.Join(serverLines, "\n")
	if len(newLines) > 0 {
		newContent += "\n" + strings.Join(newLines, "\n")
	}
	if !strings.HasSuffix(newContent, "\n") {
		newContent += "\n"
	}

	if err := io.Write(configPath, newContent, 0644); err != nil {
		return err
	}

	// 不同发行版的服务名不同
	_ = systemctl.Restart(ctx, "chronyd")
	_ = systemctl.Restart(ctx, "chrony")

	return nil
}
