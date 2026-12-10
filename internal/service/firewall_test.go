package service

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/go-chi/chi/v5"
	"github.com/leonelquinteros/gotext"
	"github.com/libtnb/assert/check"
	"github.com/libtnb/validator"

	"github.com/acepanel/panel/v3/internal/request"
	"github.com/acepanel/panel/v3/internal/rule"
	"github.com/acepanel/panel/v3/pkg/firewall"
)

// 端口落在规则范围内、协议有交集的转发才算这条规则的
func TestFirewallForwardsInRange(t *testing.T) {
	s := &FirewallService{}
	forwards := []firewall.FireForwardInfo{
		{Port: 3389, Protocol: firewall.ProtocolTCP, TargetIP: "10.0.0.2", TargetPort: 3389},
		{Port: 3389, Protocol: firewall.ProtocolUDP, TargetPort: 13389},
		{Port: 8080, Protocol: firewall.ProtocolTCP, TargetIP: "10.0.0.3", TargetPort: 80},
	}

	tcp := s.forwardsInRange(firewall.FireInfo{PortStart: 3389, PortEnd: 3389, Protocol: firewall.ProtocolTCP}, forwards)
	check.DeepEqual(t, tcp, forwards[:1])

	both := s.forwardsInRange(firewall.FireInfo{PortStart: 3000, PortEnd: 9000, Protocol: firewall.ProtocolTCPUDP}, forwards)
	check.DeepEqual(t, both, forwards)

	none := s.forwardsInRange(firewall.FireInfo{PortStart: 80, PortEnd: 443, Protocol: firewall.ProtocolTCP}, forwards)
	check.Len(t, none, 0)
	check.NotNil(t, none)
}

// IP 规则不带地址会对所有来源生效，且面板的规则列表里看不到，必须拒绝
func TestFirewallIPRuleRequiresAddress(t *testing.T) {
	prev := defaultValidator
	SetValidator(validator.MustNew(validator.WithStrictRequired(), validator.WithRules(rule.Rules(gotext.NewLocale("", "en"))...)))
	t.Cleanup(func() { SetValidator(prev) })

	bind := func(address string) error {
		body := `{"family":"ipv4","protocol":"tcp","address":"` + address + `","strategy":"drop","direction":"in"}`
		req := httptest.NewRequest(http.MethodPost, "/api/firewall/ip_rule", strings.NewReader(body))
		req.Header.Set("Content-Type", "application/json")
		req = req.WithContext(context.WithValue(req.Context(), chi.RouteCtxKey, chi.NewRouteContext()))
		_, err := Bind[request.FirewallIPRule](req)
		return err
	}

	check.Error(t, bind(""))
	check.Error(t, bind("example.com"))
	check.NoError(t, bind("1.2.3.4"))
	check.NoError(t, bind("172.16.0.0/16"))
}
