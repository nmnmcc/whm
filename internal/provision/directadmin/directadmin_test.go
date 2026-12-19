package directadmin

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

const ok = "error=0&text=Done&details="

func account() provision.Account {
	return provision.Account{
		Server:   provision.Server{Hostname: "da.example.net", IP: "192.0.2.10", Username: "reseller", Secret: "LOGINKEY"},
		Client:   provision.Client{Email: "jo@example.org"},
		Domain:   "example.com",
		Username: "jo",
		Password: "s3cret&=x",
		Product:  plugin.Config{"package": "basic"},
	}
}

func TestModule(t *testing.T) {
	type call struct {
		method, path string
		params       url.Values // query for GET, form for POST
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
		resps: []paneltest.Response{{Body: "list[]=jo&list[]=bob"}},
		calls: []call{{"GET", "/CMD_API_SHOW_USERS", url.Values{}}},
	}, {
		name: "test bad credentials",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps:   []paneltest.Response{{ContentType: "text/html", Body: "\n<html><form action=CMD_LOGIN>"}},
		calls:   []call{{"GET", "/CMD_API_SHOW_USERS", url.Values{}}},
		wantErr: "HTML page",
	}, {
		name: "test server error",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps:   []paneltest.Response{{Status: 500}},
		calls:   []call{{"GET", "/CMD_API_SHOW_USERS", url.Values{}}},
		wantErr: "HTTP 500",
	}, {
		name: "create",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		resps: []paneltest.Response{{Body: "error=0&text=User%20created&details="}},
		calls: []call{{"POST", "/CMD_API_ACCOUNT_USER", url.Values{
			"action": {"create"}, "add": {"Submit"}, "username": {"jo"}, "email": {"jo@example.org"},
			"passwd": {"s3cret&=x"}, "passwd2": {"s3cret&=x"}, "domain": {"example.com"},
			"package": {"basic"}, "ip": {"192.0.2.10"}, "notify": {"no"},
		}}},
		want: provision.Result{Username: "jo"},
	}, {
		name: "create derives username, product ip",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: func(a *provision.Account) {
			a.Username, a.Domain = "", "www.supercalifragilistic.example"
			a.Product["ip"] = "192.0.2.99"
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"POST", "/CMD_API_ACCOUNT_USER", url.Values{
			"action": {"create"}, "add": {"Submit"}, "username": {"supercalif"}, "email": {"jo@example.org"},
			"passwd": {"s3cret&=x"}, "passwd2": {"s3cret&=x"}, "domain": {"www.supercalifragilistic.example"},
			"package": {"basic"}, "ip": {"192.0.2.99"}, "notify": {"no"},
		}}},
		want: provision.Result{Username: "supercalif"},
	}, {
		name: "create refused",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		resps: []paneltest.Response{{Body: "error=1&text=Unable%20to%20Create%20User&details=That%20domain%20already%20exists"}},
		calls: []call{{"POST", "/CMD_API_ACCOUNT_USER", url.Values{
			"action": {"create"}, "add": {"Submit"}, "username": {"jo"}, "email": {"jo@example.org"},
			"passwd": {"s3cret&=x"}, "passwd2": {"s3cret&=x"}, "domain": {"example.com"},
			"package": {"basic"}, "ip": {"192.0.2.10"}, "notify": {"no"},
		}}},
		want:    provision.Result{},
		wantErr: "directadmin: CMD_API_ACCOUNT_USER: Unable to Create User: That domain already exists",
	}, {
		name: "create without email",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Client.Email = "" },
		want:    provision.Result{},
		wantErr: "no email",
	}, {
		name: "suspend",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Suspend(ctx, a, "overdue")
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"POST", "/CMD_API_SELECT_USERS", url.Values{
			"location": {"CMD_SELECT_USERS"}, "suspend": {"Suspend"}, "select0": {"jo"},
		}}},
	}, {
		name: "unsuspend",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Unsuspend(ctx, a)
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"POST", "/CMD_API_SELECT_USERS", url.Values{
			"location": {"CMD_SELECT_USERS"}, "suspend": {"Unsuspend"}, "select0": {"jo"},
		}}},
	}, {
		name: "terminate",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Terminate(ctx, a)
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"POST", "/CMD_API_SELECT_USERS", url.Values{
			"confirmed": {"Confirm"}, "delete": {"yes"}, "select0": {"jo"},
		}}},
	}, {
		name: "terminate bad username",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Terminate(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Username = "jo&select1=admin" },
		wantErr: "invalid username",
	}, {
		name: "change package",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePackage(ctx, a)
		},
		edit:  func(a *provision.Account) { a.Options = map[string]string{"package": "pro"} },
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"POST", "/CMD_API_MODIFY_USER", url.Values{
			"action": {"package"}, "user": {"jo"}, "package": {"pro"},
		}}},
	}, {
		name: "change password",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePassword(ctx, a)
		},
		resps: []paneltest.Response{{Body: ok}},
		calls: []call{{"POST", "/CMD_API_USER_PASSWD", url.Values{
			"username": {"jo"}, "passwd": {"s3cret&=x"}, "passwd2": {"s3cret&=x"},
		}}},
	}, {
		name: "usage",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Usage(ctx, a)
		},
		resps: []paneltest.Response{
			{Body: "bandwidth=1234.56&quota=99.4&domainptr=0"},
			{Body: "bandwidth=unlimited&quota=2048&package=basic"},
		},
		calls: []call{
			{"GET", "/CMD_API_SHOW_USER_USAGE", url.Values{"user": {"jo"}}},
			{"GET", "/CMD_API_SHOW_USER_CONFIG", url.Values{"user": {"jo"}}},
		},
		want: provision.Usage{DiskMB: 99, DiskLimitMB: 2048, BandwidthMB: 1235},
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
				t.Errorf("error leaks the secret: %v", err)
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
				if r.Method != c.method || r.Path != c.path {
					t.Errorf("request %d: %s %s, want %s %s", i, r.Method, r.Path, c.method, c.path)
				}
				user, pass, ok := (&http.Request{Header: r.Header}).BasicAuth()
				if !ok || user != "reseller" || pass != "LOGINKEY" {
					t.Errorf("request %d: basic auth %q %q %v", i, user, pass, ok)
				}
				params := r.Query
				if c.method == http.MethodPost {
					params = r.Form
					if len(r.Query) != 0 {
						t.Errorf("request %d: POST with query %v", i, r.Query)
					}
				}
				if !reflect.DeepEqual(params, c.params) {
					t.Errorf("request %d: params %v, want %v", i, params, c.params)
				}
			}
		})
	}
}

func TestErrorType(t *testing.T) {
	p := paneltest.New(t, paneltest.Response{Body: "error=1&text=No%20such%20user"})
	m := &Module{base: func(provision.Server) (*url.URL, error) { return p.URL(), nil }}
	err := m.Unsuspend(context.Background(), account())
	var e *Error
	if !errors.As(err, &e) || e.Cmd != "CMD_API_SELECT_USERS" || e.Text != "No such user" {
		t.Fatalf("err = %#v", err)
	}
}
