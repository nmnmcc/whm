package plesk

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

func account() provision.Account {
	return provision.Account{
		Server:   provision.Server{Hostname: "plesk.example.net", IP: "192.0.2.20", Secret: "SECRETKEY"},
		Client:   provision.Client{FirstName: "Jo", LastName: "<Doe>", Company: "Jo & Co", Email: "jo@example.org", Country: "NL"},
		Domain:   "example.com",
		Username: "jo",
		Password: "s3cret<&>",
		Product:  plugin.Config{"plan": "Default Domain"},
		Data:     map[string]string{DataCustomerID: "7", DataWebspaceID: "12"},
	}
}

// reply wraps one operation result the way Plesk does.
func reply(operator, op, inner string) paneltest.Response {
	return paneltest.Response{ContentType: "text/xml", Body: `<?xml version="1.0" encoding="UTF-8"?>
<packet version="1.6.9.1"><` + operator + `><` + op + `><result>` + inner + `</result></` + op + `></` + operator + `></packet>`}
}

const head = `<?xml version="1.0" encoding="UTF-8"?>` + "\n"

func TestModule(t *testing.T) {
	tests := []struct {
		name    string
		run     func(context.Context, *Module, provision.Account) (any, error)
		edit    func(*provision.Account)
		resps   []paneltest.Response
		bodies  []string // exact request packets
		want    any
		wantErr string
	}{{
		name: "test",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps:  []paneltest.Response{reply("server", "get", `<status>ok</status><gen_info><server_name>p</server_name></gen_info>`)},
		bodies: []string{`<packet><server><get><gen_info></gen_info></get></server></packet>`},
	}, {
		name: "test bad key",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps: []paneltest.Response{{Body: `<?xml version="1.0"?><packet version="1.6.9.1"><system><status>error</status>` +
			`<errcode>1001</errcode><errtext>Authentication failed - wrong password.</errtext></system></packet>`}},
		bodies:  []string{`<packet><server><get><gen_info></gen_info></get></server></packet>`},
		wantErr: "plesk: server get: Authentication failed - wrong password. (error 1001)",
	}, {
		name: "create",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: func(a *provision.Account) { a.Data = nil },
		resps: []paneltest.Response{
			reply("customer", "add", `<status>ok</status><id>7</id><guid>abc</guid>`),
			reply("webspace", "add", `<status>ok</status><id>12</id><guid>def</guid>`),
		},
		bodies: []string{
			`<packet><customer><add><gen_info><cname>Jo &amp; Co</cname><pname>Jo &lt;Doe&gt;</pname><login>jo</login>` +
				`<passwd>s3cret&lt;&amp;&gt;</passwd><email>jo@example.org</email><country>NL</country></gen_info></add></customer></packet>`,
			`<packet><webspace><add><gen_setup><name>example.com</name><owner-id>7</owner-id><htype>vrt_hst</htype>` +
				`<ip_address>192.0.2.20</ip_address></gen_setup><hosting><vrt_hst>` +
				`<property><name>ftp_login</name><value>jo</value></property>` +
				`<property><name>ftp_password</name><value>s3cret&lt;&amp;&gt;</value></property>` +
				`<ip_address>192.0.2.20</ip_address></vrt_hst></hosting><plan-name>Default Domain</plan-name></add></webspace></packet>`,
		},
		want: provision.Result{Username: "jo", Data: map[string]string{DataCustomerID: "7", DataWebspaceID: "12"}},
	}, {
		name: "create rolls back the customer",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: func(a *provision.Account) {
			a.Username, a.Domain, a.Client = "", "shop.example.org", provision.Client{}
			a.Product["ip"] = "192.0.2.21"
		},
		resps: []paneltest.Response{
			reply("customer", "add", `<status>ok</status><id>8</id>`),
			reply("webspace", "add", `<status>error</status><errcode>1007</errcode><errtext>Domain already exists.</errtext>`),
			reply("customer", "del", `<status>ok</status><filter-id>8</filter-id><id>8</id>`),
		},
		bodies: []string{
			`<packet><customer><add><gen_info><pname>shop</pname><login>shop</login><passwd>s3cret&lt;&amp;&gt;</passwd>` +
				`</gen_info></add></customer></packet>`,
			`<packet><webspace><add><gen_setup><name>shop.example.org</name><owner-id>8</owner-id><htype>vrt_hst</htype>` +
				`<ip_address>192.0.2.21</ip_address></gen_setup><hosting><vrt_hst>` +
				`<property><name>ftp_login</name><value>shop</value></property>` +
				`<property><name>ftp_password</name><value>s3cret&lt;&amp;&gt;</value></property>` +
				`<ip_address>192.0.2.21</ip_address></vrt_hst></hosting><plan-name>Default Domain</plan-name></add></webspace></packet>`,
			`<packet><customer><del><filter><id>8</id></filter></del></customer></packet>`,
		},
		want:    provision.Result{},
		wantErr: "plesk: webspace add: Domain already exists. (error 1007)",
	}, {
		name: "suspend",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Suspend(ctx, a, "overdue")
		},
		resps: []paneltest.Response{reply("webspace", "set", `<status>ok</status><filter-id>12</filter-id><id>12</id>`)},
		bodies: []string{`<packet><webspace><set><filter><id>12</id></filter><values><gen_setup><status>16</status>` +
			`</gen_setup></values></set></webspace></packet>`},
	}, {
		name: "unsuspend by domain",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Unsuspend(ctx, a)
		},
		edit:  func(a *provision.Account) { a.Data = nil },
		resps: []paneltest.Response{reply("webspace", "set", `<status>ok</status><id>12</id>`)},
		bodies: []string{`<packet><webspace><set><filter><name>example.com</name></filter><values><gen_setup><status>0</status>` +
			`</gen_setup></values></set></webspace></packet>`},
	}, {
		name: "terminate",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Terminate(ctx, a)
		},
		resps: []paneltest.Response{
			reply("webspace", "del", `<status>ok</status><id>12</id>`),
			reply("customer", "del", `<status>ok</status><id>7</id>`),
		},
		bodies: []string{
			`<packet><webspace><del><filter><id>12</id></filter></del></webspace></packet>`,
			`<packet><customer><del><filter><id>7</id></filter></del></customer></packet>`,
		},
	}, {
		name: "terminate bad stored id",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Terminate(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Data[DataWebspaceID] = "12</id><name>x" },
		wantErr: "invalid webspace id",
	}, {
		name: "change package",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePackage(ctx, a)
		},
		edit: func(a *provision.Account) { a.Options = map[string]string{"plan": "Unlimited"} },
		resps: []paneltest.Response{
			reply("service-plan", "get", `<status>ok</status><id>3</id><name>Unlimited</name><guid>5c1f-guid</guid>`),
			reply("webspace", "switch-subscription", `<status>ok</status><id>12</id>`),
		},
		bodies: []string{
			`<packet><service-plan><get><filter><name>Unlimited</name></filter></get></service-plan></packet>`,
			`<packet><webspace><switch-subscription><filter><id>12</id></filter><plan-guid>5c1f-guid</plan-guid>` +
				`</switch-subscription></webspace></packet>`,
		},
	}, {
		name: "change package unknown plan",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePackage(ctx, a)
		},
		resps:   []paneltest.Response{reply("service-plan", "get", `<status>error</status><errcode>1013</errcode><errtext>Service plan does not exist</errtext>`)},
		bodies:  []string{`<packet><service-plan><get><filter><name>Default Domain</name></filter></get></service-plan></packet>`},
		wantErr: "plesk: service-plan get: Service plan does not exist (error 1013)",
	}, {
		name: "change password",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePassword(ctx, a)
		},
		resps: []paneltest.Response{
			reply("webspace", "set", `<status>ok</status><id>12</id>`),
			reply("customer", "set", `<status>ok</status><id>7</id>`),
		},
		bodies: []string{
			`<packet><webspace><set><filter><id>12</id></filter><values><hosting><vrt_hst>` +
				`<property><name>ftp_password</name><value>s3cret&lt;&amp;&gt;</value></property>` +
				`</vrt_hst></hosting></values></set></webspace></packet>`,
			`<packet><customer><set><filter><id>7</id></filter><values><gen_info><passwd>s3cret&lt;&amp;&gt;</passwd>` +
				`</gen_info></values></set></customer></packet>`,
		},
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
			if len(reqs) != len(tt.bodies) {
				t.Fatalf("%d requests, want %d", len(reqs), len(tt.bodies))
			}
			for i, r := range reqs {
				if r.Method != http.MethodPost || r.Path != "/enterprise/control/agent.php" {
					t.Errorf("request %d: %s %s", i, r.Method, r.Path)
				}
				if r.Header.Get("KEY") != "SECRETKEY" || r.Header.Get("HTTP_AUTH_LOGIN") != "" {
					t.Errorf("request %d: auth headers %v", i, r.Header)
				}
				if r.Body != head+tt.bodies[i] {
					t.Errorf("request %d body:\n got %s\nwant %s", i, r.Body, head+tt.bodies[i])
				}
			}
		})
	}
}

func TestLoginAuth(t *testing.T) {
	p := paneltest.New(t, reply("server", "get", `<status>ok</status>`))
	m := &Module{base: func(provision.Server) (*url.URL, error) { return p.URL(), nil }}
	if err := m.Test(context.Background(), provision.Server{Username: "admin", Secret: "pw"}); err != nil {
		t.Fatal(err)
	}
	h := p.Requests()[0].Header
	if h.Get("HTTP_AUTH_LOGIN") != "admin" || h.Get("HTTP_AUTH_PASSWD") != "pw" || h.Get("KEY") != "" {
		t.Errorf("headers %v", h)
	}
}

func TestErrorType(t *testing.T) {
	p := paneltest.New(t, reply("webspace", "set", `<status>error</status><errcode>1013</errcode><errtext>Object not found.</errtext>`))
	m := &Module{base: func(provision.Server) (*url.URL, error) { return p.URL(), nil }}
	err := m.Unsuspend(context.Background(), account())
	var e *Error
	if !errors.As(err, &e) || e.Op != "webspace set" || e.Code != 1013 || e.Text != "Object not found." {
		t.Fatalf("err = %#v", err)
	}
}

func TestParse(t *testing.T) {
	for _, body := range []string{
		``,
		`<packet>`,
		`<packet><webspace><set></set></webspace></packet>`,
		`<packet><webspace><set><result><status>ok</status></result><result><status>ok</status></result></set></webspace></packet>`,
	} {
		if _, err := parse("op", []byte(body)); err == nil {
			t.Errorf("parse(%q) succeeded", body)
		}
	}
}
