package acme

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"strings"
	"testing"

	"github.com/libtnb/assert/check"
	"github.com/libtnb/assert/must"

	"github.com/acepanel/panel/v3/pkg/cert"
)

type accountTransport func(*http.Request) (*http.Response, error)

func (f accountTransport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

type accountJWS struct{ Protected, Payload string }

func decodeJWSPart(t *testing.T, encoded string, out any) {
	t.Helper()
	raw, err := base64.RawURLEncoding.DecodeString(encoded)
	must.NoError(t, err)
	must.NoError(t, json.Unmarshal(raw, out))
}

// 模拟代理返回自己的 Location，签名中仍须使用原站地址
func recordAccountRequests(t *testing.T, ca string) map[string]accountJWS {
	t.Helper()
	posts := make(map[string]accountJWS)
	endpoint := strings.TrimSuffix(ca, "/directory")
	old := http.DefaultClient
	t.Cleanup(func() { http.DefaultClient = old })
	http.DefaultClient = &http.Client{Transport: accountTransport(func(r *http.Request) (*http.Response, error) {
		if ca == CAGoogleCN {
			check.Equal(t, r.URL.Host, "gts.rat.dev")
		}
		h := make(http.Header)
		h.Set("Content-Type", "application/json")
		h.Set("Replay-Nonce", "nonce")
		h.Set("Location", endpoint+"/account")
		body := `{"status":"valid"}`
		switch r.Method {
		case http.MethodGet:
			body = `{"newOrder":"` + endpoint + `/order","newNonce":"` + endpoint + `/nonce","newAccount":"` + endpoint + `/new","keyChange":"` + endpoint + `/change"}`
		case http.MethodPost:
			var jws accountJWS
			must.NoError(t, json.NewDecoder(r.Body).Decode(&jws))
			_, duplicate := posts[r.URL.Path]
			check.False(t, duplicate)
			posts[r.URL.Path] = jws
		}
		return &http.Response{StatusCode: http.StatusOK, Header: h, Body: io.NopCloser(strings.NewReader(body))}, nil
	})}
	return posts
}

func TestAccountKeyRollover(t *testing.T) {
	for _, tc := range []struct {
		ca             string
		oldKey, newKey KeyType
		oldAlg, newAlg string
	}{
		{CALetsEncrypt, KeyMLDSA44, KeyP384, "ML-DSA-44", "ES384"},
		{CAGoogle, KeyMLDSA65, KeyMLDSA87, "ML-DSA-65", "ML-DSA-87"},
		{CAGoogleCN, KeyMLDSA87, KeyMLDSA44, "ML-DSA-87", "ML-DSA-44"},
		{CAGoogleCN, KeyP384, KeyMLDSA44, "ES384", "ML-DSA-44"},
	} {
		t.Run(tc.oldAlg+" to "+tc.newAlg, func(t *testing.T) {
			posts := recordAccountRequests(t, tc.ca)
			origin := strings.TrimSuffix(CALetsEncrypt, "/directory")
			var eab *EAB
			if tc.ca != CALetsEncrypt {
				origin = strings.TrimSuffix(CAGoogle, "/directory")
				eab = &EAB{KeyID: "binding", MACKey: base64.RawURLEncoding.EncodeToString(make([]byte, 32))}
			}

			client, err := NewRegisterAccount(t.Context(), "old@example.test", tc.ca, eab, tc.oldKey, nil)
			must.NoError(t, err)
			key, err := GenerateAccountKey(tc.ca, tc.newKey)
			must.NoError(t, err)
			must.NoError(t, client.ChangeAccountKey(t.Context(), key))
			must.NoError(t, client.UpdateContact(t.Context(), "new@example.test"))
			must.Len(t, posts, 3)

			type header struct{ Alg, URL, Kid string }
			var registration, outer, inner, contact header
			decodeJWSPart(t, posts["/new"].Protected, &registration)
			check.Equal(t, registration, header{tc.oldAlg, origin + "/new", ""})
			if eab != nil {
				var binding struct{ ExternalAccountBinding accountJWS }
				var mac header
				decodeJWSPart(t, posts["/new"].Payload, &binding)
				decodeJWSPart(t, binding.ExternalAccountBinding.Protected, &mac)
				check.Equal(t, mac, header{"HS256", origin + "/new", "binding"})
			}

			var nested accountJWS
			var change struct{ Account string }
			decodeJWSPart(t, posts["/change"].Protected, &outer)
			decodeJWSPart(t, posts["/change"].Payload, &nested)
			decodeJWSPart(t, nested.Protected, &inner)
			decodeJWSPart(t, nested.Payload, &change)
			check.Equal(t, outer, header{tc.oldAlg, origin + "/change", origin + "/account"})
			check.Equal(t, inner, header{tc.newAlg, origin + "/change", ""})
			check.Equal(t, change.Account, origin+"/account")

			var update struct{ Contact []string }
			decodeJWSPart(t, posts["/account"].Protected, &contact)
			decodeJWSPart(t, posts["/account"].Payload, &update)
			check.Equal(t, contact, header{tc.newAlg, origin + "/account", origin + "/account"})
			check.DeepEqual(t, update.Contact, []string{"mailto:new@example.test"})
		})
	}
}

func TestExistingAccountUsesOnlyKey(t *testing.T) {
	posts := recordAccountRequests(t, CAGoogleCN)
	key, err := GenerateAccountKey(CAGoogleCN, KeyMLDSA44)
	must.NoError(t, err)
	encoded, err := cert.EncodeKey(key)
	must.NoError(t, err)
	_, err = NewPrivateKeyAccount(t.Context(), string(encoded), CAGoogleCN, nil)
	must.NoError(t, err)
	var payload map[string]any
	decodeJWSPart(t, posts["/new"].Payload, &payload)
	check.DeepEqual(t, payload, map[string]any{"onlyReturnExisting": true})
}

func TestMLDSAOnlyForAccounts(t *testing.T) {
	for _, keyType := range []KeyType{KeyMLDSA44, KeyMLDSA65, KeyMLDSA87} {
		_, err := generatePrivateKey(keyType)
		check.Error(t, err)
	}
}
