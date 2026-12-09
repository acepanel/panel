package os

import (
	"runtime"
	"testing"
	"time"

	"github.com/libtnb/assert/check"
)

var (
	ubuntuRelease = map[string]string{"ID": "ubuntu", "ID_LIKE": "debian", "VERSION_ID": "22.04"}
	rockyRelease  = map[string]string{"ID": "rocky", "ID_LIKE": "rhel centos fedora", "VERSION_ID": "9.6"}
)

func TestReadOSRelease(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("depends on /etc/os-release")
	}
	check.NotZero(t, readOSRelease()["ID"])
}

func TestIsDebian(t *testing.T) {
	check.True(t, isDebian(map[string]string{"ID": "debian"}))
	check.True(t, isDebian(ubuntuRelease))
	check.False(t, isDebian(rockyRelease))
	check.False(t, isDebian(nil))
}

func TestIsRHEL(t *testing.T) {
	check.True(t, isRHEL(rockyRelease))
	check.True(t, isRHEL(map[string]string{"ID": "opencloudos"}))
	check.False(t, isRHEL(ubuntuRelease))
	check.False(t, isRHEL(nil))
}

func TestIsEOL(t *testing.T) {
	check.False(t, isEOL(ubuntuRelease, time.Date(2027, 3, 1, 0, 0, 0, 0, time.UTC)))
	check.True(t, isEOL(ubuntuRelease, time.Date(2027, 5, 1, 0, 0, 0, 0, time.UTC)))

	check.False(t, isEOL(rockyRelease, time.Date(2032, 5, 1, 0, 0, 0, 0, time.UTC)))
	check.True(t, isEOL(rockyRelease, time.Date(2032, 7, 1, 0, 0, 0, 0, time.UTC)))

	// 衍生版的 VERSION_ID 不含点，不能按下标取前两段
	mint := map[string]string{"ID": "linuxmint", "ID_LIKE": "ubuntu debian", "VERSION_ID": "22"}
	check.False(t, isEOL(mint, time.Date(2040, 1, 1, 0, 0, 0, 0, time.UTC)))
	check.False(t, isEOL(nil, time.Date(2040, 1, 1, 0, 0, 0, 0, time.UTC)))
}
