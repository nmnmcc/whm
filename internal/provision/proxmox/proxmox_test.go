package proxmox

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"reflect"
	"strings"
	"testing"
	"time"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/internal/paneltest"
)

const upid = "UPID:pve1:000A1B2C:0123ABCD:65000000:qmclone:9000:root@pam!billing:"

func account() provision.Account {
	return provision.Account{
		Server:   provision.Server{Hostname: "pve.example.net", Username: "root@pam!billing", Secret: "0b6c-secret"},
		Domain:   "vps.example.com",
		Password: "s3cret&=x",
		Product: plugin.Config{
			"node": "pve1", "type": "lxc", "template": "local:vztmpl/debian-12.tar.zst",
			"cores": "2", "memory": "2048", "disk": "20", "storage": "local-zfs", "bridge": "vmbr1", "start": "1",
		},
		Data: map[string]string{DataVMID: "101", DataNode: "pve1", DataType: "lxc"},
	}
}

func qemu(a *provision.Account) {
	a.Product = plugin.Config{"node": "pve1", "type": "qemu", "clone": "9000", "cores": "4", "memory": "4096",
		"storage": "ceph", "cloudinit": "1", "start": "1"}
	a.Data = map[string]string{DataVMID: "102", DataNode: "pve1", DataType: "qemu"}
}

func data(v string) paneltest.Response { return paneltest.Response{Body: `{"data":` + v + `}`} }

func TestModule(t *testing.T) {
	type call struct {
		method, path string
		params       url.Values // query for GET/DELETE, form otherwise
	}
	const api = "/api2/json"
	tests := []struct {
		name    string
		run     func(context.Context, *Module, provision.Account) (any, error)
		edit    func(*provision.Account)
		resps   []paneltest.Response
		calls   []call
		want    any
		wantErr string
		is      error
	}{{
		name: "test",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps: []paneltest.Response{data(`{"version":"8.3.0","release":"8.3"}`)},
		calls: []call{{"GET", api + "/version", url.Values{}}},
	}, {
		name: "test bad token",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Test(ctx, a.Server)
		},
		resps:   []paneltest.Response{{Status: 401, Body: ``}},
		calls:   []call{{"GET", api + "/version", url.Values{}}},
		wantErr: "proxmox: GET /version: 401 Unauthorized",
	}, {
		name: "create lxc",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: func(a *provision.Account) { a.Data = nil; a.Options = map[string]string{"memory": "4096"} },
		resps: []paneltest.Response{
			data(`"101"`),
			data(`"UPID:pve1:1:2:3:vzcreate:101:root@pam!billing:"`),
		},
		calls: []call{
			{"GET", api + "/cluster/nextid", url.Values{}},
			{"POST", api + "/nodes/pve1/lxc", url.Values{
				"vmid": {"101"}, "ostemplate": {"local:vztmpl/debian-12.tar.zst"}, "hostname": {"vps.example.com"},
				"cores": {"2"}, "memory": {"4096"}, "rootfs": {"local-zfs:20"}, "net0": {"name=eth0,bridge=vmbr1,ip=dhcp"},
				"unprivileged": {"1"}, "password": {"s3cret&=x"}, "start": {"1"},
			}},
		},
		want: provision.Result{Username: "root", Data: map[string]string{DataVMID: "101", DataNode: "pve1", DataType: "lxc"}},
	}, {
		name: "create lxc refused",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: func(a *provision.Account) { a.Domain, a.Password = "", ""; delete(a.Product, "start") },
		resps: []paneltest.Response{
			data(`101`),
			{Status: 400, Body: `{"data":null,"errors":{"rootfs":"storage 'local-zfs' does not exist","cores":"too many"}}`},
		},
		calls: []call{
			{"GET", api + "/cluster/nextid", url.Values{}},
			{"POST", api + "/nodes/pve1/lxc", url.Values{
				"vmid": {"101"}, "ostemplate": {"local:vztmpl/debian-12.tar.zst"}, "hostname": {"vm101"},
				"cores": {"2"}, "memory": {"2048"}, "rootfs": {"local-zfs:20"}, "net0": {"name=eth0,bridge=vmbr1,ip=dhcp"},
				"unprivileged": {"1"},
			}},
		},
		want:    provision.Result{},
		wantErr: "proxmox: POST /nodes/pve1/lxc: 400 Bad Request; cores: too many; rootfs: storage 'local-zfs' does not exist",
	}, {
		name: "create bad bridge",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Product["bridge"] = "vmbr0,firewall=0" },
		want:    provision.Result{},
		wantErr: "invalid storage",
	}, {
		name: "create bad node",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Product["node"] = "../../access" },
		want:    provision.Result{},
		wantErr: "invalid node",
	}, {
		name: "create qemu",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: func(a *provision.Account) { qemu(a); a.Username = "admin" },
		resps: []paneltest.Response{
			data(`102`),
			data(`"` + upid + `"`),
			data(`{"status":"running"}`),
			data(`{"status":"stopped","exitstatus":"OK"}`),
			data(`null`),
			data(`"UPID:pve1:1:2:3:qmstart:102:root@pam!billing:"`),
		},
		calls: []call{
			{"GET", api + "/cluster/nextid", url.Values{}},
			{"POST", api + "/nodes/pve1/qemu/9000/clone", url.Values{
				"newid": {"102"}, "name": {"vps.example.com"}, "full": {"1"}, "storage": {"ceph"},
			}},
			{"GET", api + "/nodes/pve1/tasks/" + upid + "/status", url.Values{}},
			{"GET", api + "/nodes/pve1/tasks/" + upid + "/status", url.Values{}},
			{"PUT", api + "/nodes/pve1/qemu/102/config", url.Values{
				"cores": {"4"}, "memory": {"4096"}, "ciuser": {"admin"}, "ipconfig0": {"ip=dhcp"}, "cipassword": {"s3cret&=x"},
			}},
			{"POST", api + "/nodes/pve1/qemu/102/status/start", url.Values{}},
		},
		want: provision.Result{Username: "admin", Data: map[string]string{DataVMID: "102", DataNode: "pve1", DataType: "qemu"}},
	}, {
		name: "create qemu clone task fails",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: qemu,
		resps: []paneltest.Response{
			data(`102`),
			data(`"` + upid + `"`),
			data(`{"status":"stopped","exitstatus":"storage 'ceph' is full"}`),
		},
		calls: []call{
			{"GET", api + "/cluster/nextid", url.Values{}},
			{"POST", api + "/nodes/pve1/qemu/9000/clone", url.Values{
				"newid": {"102"}, "name": {"vps.example.com"}, "full": {"1"}, "storage": {"ceph"},
			}},
			{"GET", api + "/nodes/pve1/tasks/" + upid + "/status", url.Values{}},
		},
		want:    provision.Result{},
		wantErr: "storage 'ceph' is full",
	}, {
		name: "create qemu config fails, clone deleted",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Create(ctx, a)
		},
		edit: qemu,
		resps: []paneltest.Response{
			data(`102`),
			data(`"` + upid + `"`),
			data(`{"status":"stopped","exitstatus":"WARNINGS: 1"}`),
			{Status: 500, Body: `{"data":null}`},
			data(`"UPID:pve1:1:2:3:qmdestroy:102:root@pam!billing:"`),
		},
		calls: []call{
			{"GET", api + "/cluster/nextid", url.Values{}},
			{"POST", api + "/nodes/pve1/qemu/9000/clone", url.Values{
				"newid": {"102"}, "name": {"vps.example.com"}, "full": {"1"}, "storage": {"ceph"},
			}},
			{"GET", api + "/nodes/pve1/tasks/" + upid + "/status", url.Values{}},
			{"PUT", api + "/nodes/pve1/qemu/102/config", url.Values{
				"cores": {"4"}, "memory": {"4096"}, "ciuser": {"root"}, "ipconfig0": {"ip=dhcp"}, "cipassword": {"s3cret&=x"},
			}},
			{"DELETE", api + "/nodes/pve1/qemu/102", url.Values{"purge": {"1"}}},
		},
		want:    provision.Result{},
		wantErr: "proxmox: PUT /nodes/pve1/qemu/102/config: 500 Internal Server Error",
	}, {
		name: "suspend running",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Suspend(ctx, a, "overdue")
		},
		resps: []paneltest.Response{data(`{"status":"running"}`), data(`"UPID:x"`)},
		calls: []call{
			{"GET", api + "/nodes/pve1/lxc/101/status/current", url.Values{}},
			{"POST", api + "/nodes/pve1/lxc/101/status/stop", url.Values{}},
		},
	}, {
		name: "suspend stopped",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Suspend(ctx, a, "overdue")
		},
		resps: []paneltest.Response{data(`{"status":"stopped"}`)},
		calls: []call{{"GET", api + "/nodes/pve1/lxc/101/status/current", url.Values{}}},
	}, {
		name: "unsuspend",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Unsuspend(ctx, a)
		},
		edit:  qemu,
		resps: []paneltest.Response{data(`{"status":"stopped"}`), data(`"UPID:x"`)},
		calls: []call{
			{"GET", api + "/nodes/pve1/qemu/102/status/current", url.Values{}},
			{"POST", api + "/nodes/pve1/qemu/102/status/start", url.Values{}},
		},
	}, {
		name: "unsuspend missing vmid",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Unsuspend(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Data = nil },
		wantErr: "no valid vmid",
	}, {
		name: "terminate running",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.Terminate(ctx, a)
		},
		resps: []paneltest.Response{
			data(`{"status":"running"}`),
			data(`"` + upid + `"`),
			data(`{"status":"stopped","exitstatus":"OK"}`),
			data(`"UPID:pve1:1:2:3:vzdestroy:101:root@pam!billing:"`),
		},
		calls: []call{
			{"GET", api + "/nodes/pve1/lxc/101/status/current", url.Values{}},
			{"POST", api + "/nodes/pve1/lxc/101/status/stop", url.Values{}},
			{"GET", api + "/nodes/pve1/tasks/" + upid + "/status", url.Values{}},
			{"DELETE", api + "/nodes/pve1/lxc/101", url.Values{"purge": {"1"}}},
		},
	}, {
		name: "change package",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePackage(ctx, a)
		},
		edit:  func(a *provision.Account) { a.Options = map[string]string{"cores": "8"} },
		resps: []paneltest.Response{data(`null`)},
		calls: []call{{"PUT", api + "/nodes/pve1/lxc/101/config", url.Values{"cores": {"8"}, "memory": {"2048"}}}},
	}, {
		name: "change package bad option",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePackage(ctx, a)
		},
		edit:    func(a *provision.Account) { a.Options = map[string]string{"memory": "-1"} },
		wantErr: `invalid memory "-1"`,
	}, {
		name: "change password lxc",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePassword(ctx, a)
		},
		is: provision.ErrNotSupported,
	}, {
		name: "change password qemu cloud-init",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return nil, m.ChangePassword(ctx, a)
		},
		edit:  qemu,
		resps: []paneltest.Response{data(`null`)},
		calls: []call{{"PUT", api + "/nodes/pve1/qemu/102/config", url.Values{"cipassword": {"s3cret&=x"}}}},
	}, {
		name: "usage",
		run: func(ctx context.Context, m *Module, a provision.Account) (any, error) {
			return m.Usage(ctx, a)
		},
		resps: []paneltest.Response{data(`{"status":"running","disk":1073741824,"maxdisk":21474836480}`)},
		calls: []call{{"GET", api + "/nodes/pve1/lxc/101/status/current", url.Values{}}},
		want:  provision.Usage{DiskMB: 1024, DiskLimitMB: 20480},
	}}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			p := paneltest.New(t, tt.resps...)
			m := New()
			m.base = func(provision.Server) (*url.URL, error) { return p.URL(), nil }
			m.poll = time.Millisecond
			a := account()
			if tt.edit != nil {
				tt.edit(&a)
			}
			got, err := tt.run(context.Background(), m, a)
			switch {
			case tt.is != nil:
				if !errors.Is(err, tt.is) {
					t.Fatalf("error = %v, want %v", err, tt.is)
				}
			case tt.wantErr == "" && err != nil:
				t.Fatalf("error: %v", err)
			case tt.wantErr != "" && (err == nil || !strings.Contains(err.Error(), tt.wantErr)):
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
				if got := r.Header.Get("Authorization"); got != "PVEAPIToken=root@pam!billing=0b6c-secret" {
					t.Errorf("request %d: Authorization %q", i, got)
				}
				params := r.Query
				if c.method == http.MethodPost || c.method == http.MethodPut {
					params = r.Form
					if params == nil {
						params = url.Values{}
					}
				}
				if !reflect.DeepEqual(params, c.params) {
					t.Errorf("request %d: params %v, want %v", i, params, c.params)
				}
			}
		})
	}
}

func TestWaitHonoursContext(t *testing.T) {
	p := paneltest.New(t, data(`{"status":"running"}`))
	m := &Module{base: func(provision.Server) (*url.URL, error) { return p.URL(), nil }, poll: time.Hour}
	ctx, cancel := context.WithTimeout(context.Background(), 20*time.Millisecond)
	defer cancel()
	err := m.wait(ctx, provision.Server{}, "pve1", upid)
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Fatalf("err = %v", err)
	}
}

func TestValidID(t *testing.T) {
	for s, want := range map[string]bool{"vmbr0": true, "vmbr0.100": true, "local-lvm": true, "": false, "-x": false, "a,b": false, "a=b": false, "a:b": false} {
		if got := validID(s); got != want {
			t.Errorf("validID(%q) = %v", s, got)
		}
	}
}
