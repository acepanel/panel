package lsapi

import (
	"bytes"
	"context"
	"encoding/binary"
	"fmt"
	"io"
	"maps"
	"net"
	"runtime"
	"slices"
	"time"
)

const (
	packetHeaderLen = 8

	typeBeginRequest = 1
	typeRespHeader   = 3
	typeRespStream   = 4
	typeRespEnd      = 5
	typeStderrStream = 6

	// 已知头索引表 uint16[25] + int32[25]，中间有 2 字节对齐填充
	headerIndexLen = 25*2 + 2 + 25*4

	maxPacketLen = 16 << 20

	// lsphp readReq 的请求长度上限
	maxRequestLen = 256 << 10
	maxBodyLen    = 32 << 20
	// ctx 未设期限时的读写超时
	defaultTimeout = 30 * time.Second

	maxEnvLen   = 65534 // 长度字段为含结尾 0 的 uint16
	maxEnvCount = 8192  // 取自 lsphp parseEnv
)

// fixedKeys 由请求头偏移字段引用，必须存在且排在最前
var fixedKeys = []string{"SCRIPT_FILENAME", "SCRIPT_NAME", "QUERY_STRING", "REQUEST_METHOD"}

// endianFlag 同 lsapidef.h，仅 x86 标为小端
var endianFlag = func() byte {
	if runtime.GOARCH == "amd64" || runtime.GOARCH == "386" {
		return 0
	}
	return 1
}()

// Request 返回的响应体不含响应头
func Request(ctx context.Context, network, address string, params map[string]string) ([]byte, error) {
	req, err := buildRequest(params)
	if err != nil {
		return nil, err
	}

	var dialer net.Dialer
	conn, err := dialer.DialContext(ctx, network, address)
	if err != nil {
		return nil, err
	}
	defer func() { _ = conn.Close() }()
	deadline, ok := ctx.Deadline()
	if !ok {
		deadline = time.Now().Add(defaultTimeout)
	}
	_ = conn.SetDeadline(deadline)

	if _, err = conn.Write(req); err != nil {
		return nil, err
	}

	var body, stderr bytes.Buffer
	var status uint32
	header := make([]byte, packetHeaderLen)
	for {
		if _, err = io.ReadFull(conn, header); err != nil {
			// 连接提前断开时优先返回 stderr
			if stderr.Len() > 0 {
				return nil, fmt.Errorf("lsapi stderr: %s", stderr.String())
			}
			return nil, err
		}
		if header[0] != 'L' || header[1] != 'S' {
			return nil, fmt.Errorf("lsapi: bad packet signature %q", header[:2])
		}

		size := binary.NativeEndian.Uint32(header[4:8])
		length := int(size) - packetHeaderLen
		if length < 0 || length > maxPacketLen {
			return nil, fmt.Errorf("lsapi: bad packet length %d", size)
		}
		payload := make([]byte, length)
		if _, err = io.ReadFull(conn, payload); err != nil {
			return nil, err
		}

		switch header[2] {
		case typeRespStream:
			if body.Len()+len(payload) > maxBodyLen {
				return nil, fmt.Errorf("lsapi: response exceeds %d bytes", maxBodyLen)
			}
			body.Write(payload)
		case typeStderrStream:
			// prefork 子进程经 stderr 上报 pid，不是错误输出
			if bytes.HasPrefix(payload, []byte("\x00PID")) {
				continue
			}
			stderr.Write(payload)
		case typeRespHeader:
			if len(payload) >= 8 {
				status = binary.NativeEndian.Uint32(payload[4:8])
			}
		case typeRespEnd:
			if body.Len() > 0 {
				return body.Bytes(), nil
			}
			if stderr.Len() > 0 {
				return nil, fmt.Errorf("lsapi stderr: %s", stderr.String())
			}
			if status >= 400 {
				return nil, fmt.Errorf("lsapi: php returned status %d", status)
			}
			return nil, nil
		}
	}
}

// buildRequest 构造定长头、环境变量区和 8 字节对齐的已知头索引表
func buildRequest(params map[string]string) ([]byte, error) {
	keys := make([]string, len(fixedKeys), len(params)+len(fixedKeys))
	copy(keys, fixedKeys)
	for _, name := range slices.Sorted(maps.Keys(params)) {
		// 超长键值会导致包错位
		if slices.Contains(fixedKeys, name) || len(name) > maxEnvLen || len(params[name]) > maxEnvLen {
			continue
		}
		keys = append(keys, name)
	}
	if len(keys) > maxEnvCount {
		keys = keys[:maxEnvCount]
	}

	reqHeaderLen := packetHeaderLen + 4*9
	envLen := 4 + 4 // 两个环境变量区各有 4 字节结束符
	for _, name := range keys {
		value := params[name]
		if len(value) > maxEnvLen {
			value = ""
		}
		envLen += 4 + len(name) + 1 + len(value) + 1
	}

	total := reqHeaderLen + envLen
	pad := (8 - total%8) % 8
	total += pad + headerIndexLen

	if total > maxRequestLen {
		return nil, fmt.Errorf("lsapi: request packet too large (%d bytes)", total)
	}

	buf := make([]byte, total)
	copy(buf, []byte{'L', 'S', typeBeginRequest, endianFlag})
	binary.NativeEndian.PutUint32(buf[4:8], uint32(total))

	pos := reqHeaderLen + 4 // 跳过空的特殊环境变量区

	offsets := make([]uint32, 4)
	for i, name := range keys {
		value := params[name]
		// 固定项超长时置空
		if len(value) > maxEnvLen {
			value = ""
		}
		binary.BigEndian.PutUint16(buf[pos:], uint16(len(name)+1))    //nolint:gosec
		binary.BigEndian.PutUint16(buf[pos+2:], uint16(len(value)+1)) //nolint:gosec
		pos += 4
		pos += copy(buf[pos:], name)
		pos++
		if i < 4 {
			offsets[i] = uint32(pos) //nolint:gosec
		}
		pos += copy(buf[pos:], value)
		pos++
	}
	// 结束符与对齐填充为零值，无需写入

	// 请求头余下字段依次为正文长度、请求体长度、四个偏移、三个计数
	fields := []uint32{
		0, 0,
		offsets[0], offsets[1], offsets[2], offsets[3],
		0, uint32(len(keys)), 0, //nolint:gosec
	}
	for i, v := range fields {
		binary.NativeEndian.PutUint32(buf[packetHeaderLen+i*4:], v)
	}

	return buf, nil
}
