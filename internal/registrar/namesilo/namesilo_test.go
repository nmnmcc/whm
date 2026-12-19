package namesilo

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"testing"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/registrar"
)

const key = "s3cr3t-key"

var cfg = plugin.Config{"api_key": key}

// serve starts a fake NameSilo that expects one request for operation op
// carrying at least the parameters in want, and answers with reply.
func serve(t *testing.T, op string, want url.Values, reply string) *Registrar {
	t.Helper()
	calls := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		calls++
		if req.Method != http.MethodGet {
			t.Errorf("method = %s, want GET", req.Method)
		}
		if req.URL.Path != "/api/"+op {
			t.Errorf("path = %s, want /api/%s", req.URL.Path, op)
		}
		q := req.URL.Query()
		for k, v := range (url.Values{"version": {"1"}, "type": {"xml"}, "key": {key}}) {
			if !reflect.DeepEqual(q[k], v) {
				t.Errorf("%s = %q, want %q", k, q[k], v)
			}
		}
		for k, v := range want {
			if !reflect.DeepEqual(q[k], v) {
				t.Errorf("%s = %q, want %q", k, q[k], v)
			}
		}
		w.Header().Set("Content-Type", "text/xml")
		w.Write([]byte(reply))
	}))
	t.Cleanup(func() {
		srv.Close()
		if calls != 1 {
			t.Errorf("%d requests, want 1", calls)
		}
	})
	r := New()
	r.base = srv.URL + "/api/"
	return r
}

func ok(body string) string {
	return `<?xml version="1.0"?><namesilo><request><operation>x</operation><ip>192.0.2.1</ip></request>` +
		`<reply><code>300</code><detail>success</detail>` + body + `</reply></namesilo>`
}

func failure(code, detail string) string {
	return `<?xml version="1.0"?><namesilo><request><operation>x</operation><ip>192.0.2.1</ip></request>` +
		`<reply><code>` + code + `</code><detail>` + detail + `</detail></reply></namesilo>`
}

var registrant = registrar.Contact{
	FirstName: "Ada", LastName: "Lovelace", Email: "ada@example.org", Phone: "+44.2071234567",
	Address1: "12 St James's Square", City: "London", State: "London", Postcode: "SW1Y 4JH", Country: "GB",
}

func TestOperations(t *testing.T) {
	ctx := context.Background()
	domain := registrar.Domain{
		Name: "example.com", Years: 2, IDProtection: true,
		Nameservers: []string{"ns1.example.net", "ns2.example.net"},
		Registrant:  registrant, EPPCode: "a&b=c",
	}
	tests := []struct {
		name  string
		op    string
		want  url.Values
		reply string
		run   func(*Registrar) error
	}{
		{
			name: "register", op: "registerDomain",
			want: url.Values{
				"domain": {"example.com"}, "years": {"2"}, "private": {"1"}, "auto_renew": {"0"},
				"ns1": {"ns1.example.net"}, "ns2": {"ns2.example.net"},
				"fn": {"Ada"}, "ln": {"Lovelace"}, "ad": {"12 St James's Square"}, "cy": {"London"},
				"st": {"London"}, "zp": {"SW1Y 4JH"}, "ct": {"GB"}, "em": {"ada@example.org"}, "ph": {"+44.2071234567"},
				"cp": nil, "ad2": nil, "ns3": nil,
			},
			reply: ok(`<message>Your domain registration was successfully processed.</message><domain>example.com</domain><order_amount>17.58</order_amount>`),
			run:   func(r *Registrar) error { return r.Register(ctx, cfg, domain) },
		},
		{
			name: "register with default nameservers", op: "registerDomain",
			want:  url.Values{"domain": {"example.com"}},
			reply: failure("301", "Your domain registration was successfully processed, but one or more nameservers were invalid"),
			run:   func(r *Registrar) error { return r.Register(ctx, cfg, domain) },
		},
		{
			name: "transfer", op: "transferDomain",
			want: url.Values{
				"domain": {"example.com"}, "auth": {"a&b=c"}, "private": {"1"}, "auto_renew": {"0"},
				"fn": {"Ada"}, "years": nil,
			},
			reply: ok(`<message>Your transfer was submitted.</message>`),
			run:   func(r *Registrar) error { return r.Transfer(ctx, cfg, domain) },
		},
		{
			name: "renew", op: "renewDomain",
			want:  url.Values{"domain": {"example.com"}, "years": {"3"}},
			reply: ok(`<message>Your domain renewal was successfully processed.</message><domain>example.com</domain><order_amount>26.37</order_amount>`),
			run:   func(r *Registrar) error { return r.Renew(ctx, cfg, "example.com", 3) },
		},
		{
			name: "nameservers", op: "changeNameServers",
			want:  url.Values{"domain": {"example.com"}, "ns1": {"a.ns.example"}, "ns2": {"b.ns.example"}},
			reply: ok(""),
			run: func(r *Registrar) error {
				return r.SetNameservers(ctx, cfg, "example.com", []string{"a.ns.example", "b.ns.example"})
			},
		},
		{
			name: "lock", op: "domainLock",
			want:  url.Values{"domain": {"example.com"}},
			reply: ok(""),
			run:   func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", true) },
		},
		{
			name: "unlock", op: "domainUnlock",
			want:  url.Values{"domain": {"example.com"}},
			reply: ok(""),
			run:   func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", false) },
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.run(serve(t, tt.op, tt.want, tt.reply)); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestErrors(t *testing.T) {
	ctx := context.Background()
	tests := []struct {
		name  string
		op    string
		reply string
		run   func(*Registrar) error
		want  string
	}{
		{
			name: "invalid key", op: "renewDomain",
			reply: failure("110", "Invalid API Key"),
			run:   func(r *Registrar) error { return r.Renew(ctx, cfg, "example.com", 1) },
			want:  "namesilo: renewDomain example.com: Invalid API Key (code 110)",
		},
		{
			name: "unavailable", op: "registerDomain",
			reply: failure("261", "Domain is not available to register"),
			run: func(r *Registrar) error {
				return r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1})
			},
			want: "Domain is not available to register (code 261)",
		},
		{
			name: "301 is not success outside orders", op: "renewDomain",
			reply: failure("301", "odd"),
			run:   func(r *Registrar) error { return r.Renew(ctx, cfg, "example.com", 1) },
			want:  "odd (code 301)",
		},
		{
			name: "garbage", op: "domainLock",
			reply: "<html>bad gateway</html>",
			run:   func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", true) },
			want:  "no valid code",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.run(serve(t, tt.op, nil, tt.reply))
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("err = %v, want %q", err, tt.want)
			}
			if strings.Contains(err.Error(), key) {
				t.Fatalf("error leaks the API key: %v", err)
			}
		})
	}
}

func TestCheck(t *testing.T) {
	r := serve(t, "checkRegisterAvailability",
		url.Values{"domains": {"example.com,taken.net,fancy.io,bogus.zz"}},
		ok(`<available>`+
			`<domain price="8.99" premium="0" duration="1" renew="8.99">example.com</domain>`+
			`<domain price="1500.00" premium="1" duration="1" renew="35.00">FANCY.IO</domain>`+
			`</available>`+
			`<unavailable><domain>taken.net</domain></unavailable>`+
			`<invalid><domain>bogus.zz</domain></invalid>`))
	got, err := r.Check(context.Background(), cfg, []string{"example.com", "taken.net", "fancy.io", "bogus.zz"})
	if err != nil {
		t.Fatal(err)
	}
	want := []registrar.Availability{
		{Name: "example.com", Available: true},
		{Name: "taken.net"},
		{Name: "fancy.io", Available: true, Premium: true},
		{Name: "bogus.zz"},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}
}

func TestInfo(t *testing.T) {
	r := serve(t, "getDomainInfo", url.Values{"domain": {"example.com"}},
		ok(`<created>2020-03-01</created><expires>2027-03-01</expires><status>Active</status>`+
			`<locked>Yes</locked><private>No</private><auto_renew>No</auto_renew>`+
			`<traffic_type>Custom DNS</traffic_type><email_verification_required>No</email_verification_required>`+
			`<portfolio></portfolio><forward_url>N/A</forward_url><forward_type>N/A</forward_type>`+
			`<nameservers><nameserver position="2">NS2.EXAMPLE.NET</nameserver>`+
			`<nameserver position="1">ns1.example.net</nameserver></nameservers>`+
			`<contact_ids><registrant>1</registrant><administrative>1</administrative>`+
			`<technical>1</technical><billing>1</billing></contact_ids>`))
	got, err := r.Info(context.Background(), cfg, "example.com")
	if err != nil {
		t.Fatal(err)
	}
	want := registrar.Info{
		Expires:     date.MustParse("2027-03-01"),
		Status:      "active",
		Nameservers: []string{"ns1.example.net", "ns2.example.net"},
		Locked:      true,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}
}

func TestEPPCode(t *testing.T) {
	r := serve(t, "retrieveAuthCode", url.Values{"domain": {"example.com"}}, ok(""))
	code, err := r.EPPCode(context.Background(), cfg, "example.com")
	if code != "" || !errors.Is(err, ErrAuthCodeEmailed) {
		t.Fatalf("got %q, %v; want ErrAuthCodeEmailed", code, err)
	}
}

func TestRejectsBeforeCalling(t *testing.T) {
	ctx := context.Background()
	r := New()
	r.base = "http://127.0.0.1:1/" // unreachable: nothing must be sent
	errs := []error{
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com&key=x", Years: 1}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 0}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Nameservers: []string{"bad ns"}}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Nameservers: make([]string, 14)}),
		r.Transfer(ctx, cfg, registrar.Domain{Name: "example.com"}),
		r.Renew(ctx, cfg, "example.com", 11),
		r.SetNameservers(ctx, cfg, "example.com", nil),
		r.Renew(ctx, plugin.Config{}, "example.com", 1),
	}
	for i, err := range errs {
		if err == nil || strings.Contains(err.Error(), "connect") {
			t.Errorf("case %d: err = %v, want a validation error", i, err)
		}
	}
	if _, err := r.Check(ctx, cfg, []string{"ok.com", "Bad.com"}); err == nil {
		t.Error("Check accepted an invalid name")
	}
}

func TestTransportErrorHidesKey(t *testing.T) {
	r := New()
	r.base = "http://127.0.0.1:1/api/"
	err := r.Renew(context.Background(), cfg, "example.com", 1)
	if err == nil || strings.Contains(err.Error(), key) {
		t.Fatalf("err = %v", err)
	}
}

func TestSandbox(t *testing.T) {
	r := New()
	ctx := context.Background()
	var hosts []string
	r.client.Transport = roundTrip(func(req *http.Request) (*http.Response, error) {
		hosts = append(hosts, req.URL.Host)
		return nil, errors.New("offline")
	})
	r.Renew(ctx, cfg, "example.com", 1)
	r.Renew(ctx, plugin.Config{"api_key": key, "sandbox": "1"}, "example.com", 1)
	if want := []string{"www.namesilo.com", "ote.namesilo.com"}; !reflect.DeepEqual(hosts, want) {
		t.Fatalf("hosts = %v, want %v", hosts, want)
	}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
