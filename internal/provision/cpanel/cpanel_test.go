package cpanel

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"reflect"
	"strings"
	"testing"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/internal/paneltest"
)

const ok = `{"metadata":{"result":1,"reason":"OK","version":1},"data":{}}`

func account() provision.Account {
	return provision.Account{
		Server:   provision.Server{Hostname: "whm.example.net", Username: "reseller", Secret: "TOKEN123"},
		Client:   provision.Client{Email: "jo@example.org"},
		Domain:   "example.com",
		Username: "jo",
		Password: "s3cret&=x",
		Product:  plugin.Config{"package": "reseller_basic"},
	}
}

func TestModule(t *testing.T) {
	type call struct {
		fn   string
		form url.Values
	}
	tests := []struct {
		name    string
		run     func(context.Context, *Module, provision.Account) (any, error)
		edit    func(*provision.Account)
		resps   []paneltest.Response
		calls   []call
		want    any
		wantErr string
	}{{
		name: "test",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps: []paneltest.Response{{Body: `{"metadata":{"result":1},"data":{"version":"11.118.0.5"}}`}},
		calls: []call{{"version", url.Values{}}},
	}, {
		name: "test bad token",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps:   []paneltest.Response{{Status: 403, ContentType: "text/html", Body: "<html>Access denied</html>"}},
		calls:   []call{{"version", url.Values{}}},
		wantErr: "cpanel: version: HTTP 403 Forbidden",
	}, {
		name: "create",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: func(a *provision.Account) {
			a.Product["dedicated_ip"] = "1"
			a.Options = map[string]string{"package": "reseller_pro"}
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"createacct", url.Values{
			"username": {"jo"}, "domain": {"example.com"}, "plan": {"reseller_pro"},
			"password": {"s3cret&=x"}, "contactemail": {"jo@example.org"}, "ip": {"y"},
		}}},
		want: provision.Result{Username: "jo"},
	}, {
		name: "create derives username",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit:  func(a *provision.Account) { a.Username, a.Domain, a.Client.Email = "", "www.Test-Site.example.org", "" },
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"createacct", url.Values{
			"username": {"utestsit"}, "domain": {"www.Test-Site.example.org"},
			"plan": {"reseller_basic"}, "password": {"s3cret&=x"},
		}}},
		want: provision.Result{Username: "utestsit"},
	}, {
		name: "create refused",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		resps: []paneltest.Response{{Body: `{"metadata":{"result":0,"reason":"Sorry, a group for that username already exists."}}`}},
		calls: []call{{"createacct", url.Values{
			"username": {"jo"}, "domain": {"example.com"}, "plan": {"reseller_basic"},
			"password": {"s3cret&=x"}, "contactemail": {"jo@example.org"},
		}}},
		want:    provision.Result{},
		wantErr: "cpanel: createacct: Sorry, a group for that username already exists.",
	}, {
		name: "create bad domain",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Domain = "exa mple.com" },
		want:    provision.Result{},
		wantErr: "invalid domain",
	}, {
		name: "create bad username",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Username = "jo&x=1" },
		want:    provision.Result{},
		wantErr: "invalid username",
	}, {
		name: "suspend",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Suspend(ctx, a, "Overdue on invoice 7")
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"suspendacct", url.Values{"user": {"jo"}, "reason": {"Overdue on invoice 7"}}}},
	}, {
		name: "unsuspend",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Unsuspend(ctx, a)
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"unsuspendacct", url.Values{"user": {"jo"}}}},
	}, {
		name: "terminate",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Terminate(ctx, a)
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"removeacct", url.Values{"username": {"jo"}}}},
	}, {
		name: "terminate refused",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Terminate(ctx, a)
		},
		resps:   []paneltest.Response{{Body: `{"metadata":{"result":0,"reason":"The user “jo” does not exist."}}`}},
		calls:   []call{{"removeacct", url.Values{"username": {"jo"}}}},
		wantErr: "cpanel: removeacct: The user “jo” does not exist.",
	}, {
		name: "change package",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePackage(ctx, a)
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"changepackage", url.Values{"user": {"jo"}, "pkg": {"reseller_basic"}}}},
	}, {
		name: "change password",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePassword(ctx, a)
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"passwd", url.Values{"user": {"jo"}, "password": {"s3cret&=x"}}}},
	}, {
		name: "usage",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Usage(ctx, a)
		},
		resps: []paneltest.Response{{Body: `{"metadata":{"result":1},"data":{"acct":[{"diskused":"150M","disklimit":"2G"}]}}`}},
		calls: []call{{"accountsummary", url.Values{"user": {"jo"}}}},
		want:  provision.Usage{DiskMB: 150, DiskLimitMB: 2048},
	}, {
		name: "usage unlimited",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Usage(ctx, a)
		},
		resps: []paneltest.Response{{Body: `{"metadata":{"result":1},"data":{"acct":[{"diskused":"0M","disklimit":"unlimited"}]}}`}},
		calls: []call{{"accountsummary", url.Values{"user": {"jo"}}}},
		want:  provision.Usage{},
	}, {
		name: "login url",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.LoginURL(ctx, a)
		},
		resps: []paneltest.Response{{Body: `{"metadata":{"result":1},"data":{"url":"https://whm.example.net:2083/cpsess1/login/?session=x"}}`}},
		calls: []call{{"create_user_session", url.Values{"user": {"jo"}, "service": {"cpaneld"}}}},
		want:  "https://whm.example.net:2083/cpsess1/login/?session=x",
	}}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := paneltest.New(t, tt.resps...)
			m := New()
			m.base = func(provision.Server) (*url.URL, error) { return p.URL(), nil }
			a := account()
			if tt.edit != nil {
				tt.edit(&a)
			}
			got, err := tt.run(context.Background(), m, a)
			if tt.wantErr == "" && err != nil {
				t.Fatalf("error: %v", err)
			}
			if tt.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tt.wantErr)) {
				t.Fatalf("error = %v, want %q", err, tt.wantErr)
			}
			if err != nil && strings.Contains(err.Error(), a.Server.Secret) {
				t.Errorf("error leaks the token: %v", err)
			}
			if !reflect.DeepEqual(got, tt.want) {
				t.Errorf("got %#v, want %#v", got, tt.want)
			}
			reqs := p.Requests()
			if len(reqs) != len(tt.calls) {
				t.Fatalf("%d requests, want %d", len(reqs), len(tt.calls))
			}
			for i, r := range reqs {
				c := tt.calls[i]
				if r.Method != http.MethodPost || r.Path != "/json-api/"+c.fn || r.Query.Encode() != "api.version=1" {
					t.Errorf("request %d: %s %s?%s, want POST /json-api/%s?api.version=1", i, r.Method, r.Path, r.Query.Encode(), c.fn)
				}
				if got := r.Header.Get("Authorization"); got != "whm reseller:TOKEN123" {
					t.Errorf("request %d: Authorization %q", i, got)
				}
				if !reflect.DeepEqual(r.Form, c.form) {
					t.Errorf("request %d: form %v, want %v", i, r.Form, c.form)
				}
			}
		})
	}
}

func TestErrorType(t *testing.T) {
	p := paneltest.New(t, paneltest.Response{Body: `{"metadata":{"result":0,"reason":"no"}}`})
	m := &Module{base: func(provision.Server) (*url.URL, error) { return p.URL(), nil }}
	err := m.Unsuspend(context.Background(), account())
	var e *Error
	if !errors.As(err, &e) || e.Func != "unsuspendacct" || e.Reason != "no" {
		t.Fatalf("err = %#v", err)
	}
}

func TestDeriveUsername(t *testing.T) {
	for domain, want := range map[string]string{
		"example.com":           "example",
		"www.longdomainname.io": "longdoma",
		"4you.net":              "u4you",
		"test.com":              "utest",
		"testing-ground.org":    "utesting",
		"my-shop.co.uk":         "myshop",
	} {
		if got := deriveUsername(domain); got != want {
			t.Errorf("deriveUsername(%q) = %q, want %q", domain, got, want)
		}
	}
}

func TestMegabytes(t *testing.T) {
	for in, want := range map[string]int64{"": 0, "unlimited": 0, "100": 100, "512M": 512, "1.5G": 1536, "2048K": 2, "1T": 1 << 20} {
		if got, err := megabytes(in); err != nil || got != want {
			t.Errorf("megabytes(%q) = %d, %v; want %d", in, got, err, want)
		}
	}
	for _, in := range []string{"M", "-1M", "NaN", "Inf", "lots"} {
		if _, err := megabytes(in); err == nil {
			t.Errorf("megabytes(%q) succeeded", in)
		}
	}
}
