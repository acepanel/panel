package ntp

import (
	"encoding/binary"
	"net"
	"os/exec"
	"strings"
	"testing"
	"time"

	"github.com/google/go-cmp/cmp/cmpopts"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
)

// serveNTP 起一个本地 NTP 服务器，报告的时间是本机时间加 skew，返回它的地址
func serveNTP(t *testing.T, skew time.Duration) string {
	t.Helper()
	conn, err := net.ListenPacket("udp", "127.0.0.1:0")
	must.NoError(t, err)
	t.Cleanup(func() { _ = conn.Close() })

	go func() {
		req := make([]byte, 512)
		for {
			n, peer, err := conn.ReadFrom(req)
			if err != nil {
				return
			}
			if n < 48 {
				continue
			}
			// NTP 时间戳高 32 位是 1900 年起的秒数，低 32 位是秒的小数部分
			now := time.Now().Add(skew)
			stamp := uint64(now.Unix()+2208988800)<<32 | uint64(now.Nanosecond())<<32/uint64(time.Second) //nolint:gosec
			resp := make([]byte, 48)
			resp[0] = 0x24                               // 无闰秒，版本 4，服务器模式
			resp[1] = 1                                  // stratum
			binary.BigEndian.PutUint64(resp[16:], stamp) // reference
			copy(resp[24:32], req[40:48])                // origin 要原样带回请求的 transmit
			binary.BigEndian.PutUint64(resp[32:], stamp) // receive
			binary.BigEndian.PutUint64(resp[40:], stamp) // transmit
			_, _ = conn.WriteTo(resp, peer)
		}
	}()
	return conn.LocalAddr().String()
}

func TestNowWithDefaultAddresses(t *testing.T) {
	now, err := Now()
	if err != nil {
		t.Logf("内置 NTP 服务器不可达，回落本地时间: %v", err)
	}
	check.DeepEqual(t, now, time.Now(), cmpopts.EquateApproxTime(time.Minute))
}

func TestNowWithCustomAddress(t *testing.T) {
	// 服务器比本机快一小时，取到的应是服务器的时间而不是回落的本地时间
	now, err := Now(serveNTP(t, time.Hour))
	check.NoError(t, err)
	check.DeepEqual(t, now, time.Now().Add(time.Hour), cmpopts.EquateApproxTime(time.Minute))
}

func TestNowWithInvalidAddress(t *testing.T) {
	now, err := Now("invalid.address")
	check.ErrorIs(t, err, errNotReachable)
	// 失败时回落到本地时间，不是零值
	check.DeepEqual(t, now, time.Now(), cmpopts.EquateApproxTime(time.Minute))
}

func TestUpdateSystemTime(t *testing.T) {
	if err := exec.CommandContext(t.Context(), "date", "--version").Run(); err != nil {
		t.Skip("date 不是 GNU 版本")
	}
	err := UpdateSystemTime(t.Context(), time.Now())
	if err != nil && strings.Contains(err.Error(), "Operation not permitted") {
		t.Skipf("设置系统时间需要特权：%v", err)
	}
	check.NoError(t, err)
}
