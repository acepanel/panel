package data

import (
	"os"
	"path/filepath"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"
	"github.com/libtnb/sqlite"
	"gorm.io/gorm"

	"github.com/acepanel/panel/v3/internal/biz"
	"github.com/acepanel/panel/v3/internal/request"
)

func TestCertSaveKeepsForeignKeys(t *testing.T) {
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	must.NoError(t, db.AutoMigrate(&biz.CertAccount{}, &biz.CertDNS{}, &biz.Cert{}, &biz.Website{}))
	oldDNS, newDNS := &biz.CertDNS{Name: "old"}, &biz.CertDNS{Name: "new"}
	must.NoError(t, db.Create(oldDNS).Error)
	must.NoError(t, db.Create(newDNS).Error)
	account := &biz.CertAccount{Email: "a@example.com"}
	must.NoError(t, db.Create(account).Error)
	repo := &certRepo{db: db}
	created, err := repo.Create(&request.CertCreate{AccountID: account.ID, DNSID: oldDNS.ID, Domains: []string{"example.com"}})
	must.NoError(t, err)

	// 预加载了 Account 和 DNS 的证书改了外键再保存，外键不能被关联对象改回旧值
	cert, err := repo.Get(created.ID)
	must.NoError(t, err)
	must.NotNil(t, cert.DNS)
	cert.DNSID = newDNS.ID
	cert.AccountID = 0
	must.NoError(t, repo.Save(cert))

	cert, err = repo.Get(created.ID)
	must.NoError(t, err)
	check.Equal(t, cert.DNSID, newDNS.ID)
	check.Equal(t, cert.AccountID, uint(0))
}

func TestCertRebindWebsite(t *testing.T) {
	db, err := gorm.Open(sqlite.Open("file::memory:"), &gorm.Config{SkipDefaultTransaction: true})
	must.NoError(t, err)
	must.NoError(t, db.AutoMigrate(&biz.Cert{}, &biz.Website{}))
	site := &biz.Website{Name: "a", CertID: 2}
	other := &biz.Website{Name: "b", CertID: 2}
	must.NoError(t, db.Create(site).Error)
	must.NoError(t, db.Create(other).Error)
	repo := &certRepo{db: db}
	certID := func(w *biz.Website) uint {
		var got biz.Website
		must.NoError(t, db.First(&got, w.ID).Error)
		return got.CertID
	}

	// 只改指定的网站
	must.NoError(t, repo.RebindWebsite(site.ID, 2, 1))
	check.Equal(t, certID(site), uint(1))
	check.Equal(t, certID(other), uint(2))

	// 网站已不在 from 证书上时不动，不覆盖别处的改绑
	must.NoError(t, repo.RebindWebsite(site.ID, 2, 3))
	check.Equal(t, certID(site), uint(1))
}

func TestCertRunScript(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("TMPDIR", dir)
	out := filepath.Join(dir, "out")
	script := "printf '%s' '{cert}|{key}' > " + out
	cert := &biz.Cert{Cert: "CERT", Key: "KEY", Script: script}

	must.NoError(t, new(certRepo).RunScript(t.Context(), cert))

	got, err := os.ReadFile(out)
	must.NoError(t, err)
	check.Equal(t, string(got), "CERT|KEY")
	// 同一个对象随后还要交给钩子，脚本模板不能被展开后的证书和私钥覆盖
	check.Equal(t, cert.Script, script)

	// 带私钥的临时脚本不能留在磁盘上
	entries, err := os.ReadDir(dir)
	must.NoError(t, err)
	check.Equal(t, len(entries), 1)

	// 运行期间也只有属主可读
	cert.Script = `ls -l "$0" | cut -c1-10 > ` + out
	must.NoError(t, new(certRepo).RunScript(t.Context(), cert))
	got, err = os.ReadFile(out)
	must.NoError(t, err)
	check.Equal(t, string(got), "-rw-------\n")
}
