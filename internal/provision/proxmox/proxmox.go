// Package proxmox provisions virtual servers on Proxmox VE through its
// REST API (/api2/json, port 8006), authenticating with an API token:
//
//	Authorization: PVEAPIToken=<user>@<realm>!<tokenid>=<secret>
//
// where Server.Username holds "user@realm!tokenid" and Server.Secret the
// token's secret.
//
// A service is either an LXC container, created from an OS template, or a
// QEMU virtual machine, cloned in full from a template VM. Create stores
// the guest's id, node and type in Result.Data; every later operation
// works from those.
//
// Proxmox runs most changes as asynchronous tasks and answers with the
// task's UPID before it finishes. This module waits for a task only where
// the next step depends on it: the clone of a QEMU template (its config
// cannot be changed while the clone holds the lock) and the stop before a
// delete. Container creation, start, stop on suspend and the final delete
// are fire-and-forget: the call returns once Proxmox has accepted the
// task, and a task that fails later is visible only in Proxmox's task log.
package proxmox

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/internal/panel"
)

// DefaultPort is the Proxmox VE API port.
const DefaultPort = 8006

// Keys in provision.Result.Data.
const (
	DataVMID = "vmid"
	DataNode = "node"
	DataType = "type" // "lxc" or "qemu"
)

// Guest types.
const (
	LXC  = "lxc"
	QEMU = "qemu"
)

// Task waiting: how often to poll, and the longest to wait for one task
// (a full clone of a large disk can take minutes).
const (
	defaultPoll = 2 * time.Second
	maxWait     = 15 * time.Minute
)

// Module talks to Proxmox VE. The zero value is usable; New is the usual way.
type Module struct {
	Client *http.Client
	// base overrides panel.BaseURL; tests point it at an httptest server.
	base func(provision.Server) (*url.URL, error)
	// poll is the task polling interval; 0 means defaultPoll.
	poll time.Duration
}

var (
	_ provision.Module        = (*Module)(nil)
	_ provision.UsageReporter = (*Module)(nil)
)

// New returns a module whose client times out after 60 seconds.
func New() *Module { return &Module{Client: panel.NewClient()} }

// Error is a failure reported by Proxmox: the HTTP status line, whose
// reason phrase carries Proxmox's message, and any per-parameter errors.
type Error struct {
	Op     string // method and path, e.g. "POST /nodes/pve1/lxc"
	Status string // e.g. "500 CT 101 already exists"
	Params map[string]string
}

// Error implements error.
func (e *Error) Error() string {
	s := "proxmox: " + e.Op + ": " + e.Status
	keys := make([]string, 0, len(e.Params))
	for k := range e.Params {
		keys = append(keys, k)
	}
	slices.Sort(keys)
	for _, k := range keys {
		s += "; " + k + ": " + strings.TrimSpace(e.Params[k])
	}
	return s
}

// Name implements provision.Module.
func (*Module) Name() string { return "proxmox" }

// Label implements provision.Module.
func (*Module) Label() string { return "Proxmox VE" }

// ProductFields implements provision.Module. cores, memory and disk may be
// overridden per service by configurable options of the same name.
func (*Module) ProductFields() []plugin.Field {
	return []plugin.Field{
		{Key: "node", Label: "Node", Kind: plugin.Text, Required: true,
			Description: "Cluster node to create guests on."},
		{Key: "type", Label: "Guest type", Kind: plugin.Select, Options: []string{LXC, QEMU}, Default: LXC, Required: true},
		{Key: "template", Label: "OS template (LXC)", Kind: plugin.Text,
			Description: "Container template volume, e.g. local:vztmpl/debian-12-standard_12.7-1_amd64.tar.zst."},
		{Key: "clone", Label: "Template VM id (QEMU)", Kind: plugin.Number,
			Description: "VM to fully clone; it must live on the node above."},
		{Key: "cores", Label: "CPU cores", Kind: plugin.Number, Default: "1"},
		{Key: "memory", Label: "Memory (MB)", Kind: plugin.Number, Default: "1024"},
		{Key: "disk", Label: "Disk (GB, LXC)", Kind: plugin.Number, Default: "8",
			Description: "Root disk size of containers; VMs keep their template's disk."},
		{Key: "storage", Label: "Storage", Kind: plugin.Text, Default: "local-lvm",
			Description: "Storage for container root disks and cloned VM disks."},
		{Key: "bridge", Label: "Network bridge (LXC)", Kind: plugin.Text, Default: "vmbr0",
			Description: "Bridge for the container's eth0 (DHCP); VMs keep their template's network."},
		{Key: "cloudinit", Label: "Cloud-init (QEMU)", Kind: plugin.Bool,
			Description: "Template has a cloud-init drive: set user, password and DHCP through it."},
		{Key: "start", Label: "Start after creation", Kind: plugin.Bool, Default: "1"},
	}
}

// Test implements provision.Module by asking for the API version.
func (m *Module) Test(ctx context.Context, s provision.Server) error {
	var v struct {
		Version string `json:"version"`
	}
	if err := m.do(ctx, s, http.MethodGet, []string{"version"}, nil, &v); err != nil {
		return err
	}
	if v.Version == "" {
		return errors.New("proxmox: version: empty version in response")
	}
	return nil
}

// Create implements provision.Module. The guest id comes from
// /cluster/nextid; two concurrent creates can be handed the same id, in
// which case Proxmox refuses the second and it should be retried. The
// returned username is a.Username, or "root" if that is empty.
func (m *Module) Create(ctx context.Context, a provision.Account) (provision.Result, error) {
	// Check every setting before taking an id, so bad configuration
	// costs no requests.
	node := a.Product["node"]
	if !validNode(node) {
		return provision.Result{}, fmt.Errorf("proxmox: create: invalid node %q", node)
	}
	typ := a.Product["type"]
	if typ == "" {
		typ = LXC
	}
	user := a.Username
	if user == "" {
		user = "root"
	}
	var (
		path   []string
		p, cfg url.Values
		err    error
	)
	switch typ {
	case LXC:
		path = []string{"nodes", node, LXC}
		p, err = lxcParams(a)
	case QEMU:
		path, p, cfg, err = cloneParams(a, node, user)
	default:
		err = fmt.Errorf("proxmox: create: invalid guest type %q", typ)
	}
	if err != nil {
		return provision.Result{}, err
	}

	var raw json.RawMessage
	if err := m.do(ctx, a.Server, http.MethodGet, []string{"cluster", "nextid"}, nil, &raw); err != nil {
		return provision.Result{}, err
	}
	id, err := jsonInt(raw)
	if err != nil || id < 100 {
		return provision.Result{}, fmt.Errorf("proxmox: nextid: bad id %s", raw)
	}
	host := a.Domain
	if !panel.ValidDomain(host) {
		host = "vm" + strconv.Itoa(id)
	}
	g := guest{node: node, typ: typ, id: id}
	if typ == LXC {
		p.Set("vmid", strconv.Itoa(id))
		p.Set("hostname", host)
		err = m.do(ctx, a.Server, http.MethodPost, path, p, nil)
	} else {
		p.Set("newid", strconv.Itoa(id))
		p.Set("name", host)
		err = m.clone(ctx, a, g, path, p, cfg)
	}
	if err != nil {
		return provision.Result{}, err
	}
	return provision.Result{
		Username: user,
		Data:     map[string]string{DataVMID: strconv.Itoa(id), DataNode: node, DataType: typ},
	}, nil
}

// lxcParams returns the container creation parameters except vmid and
// hostname.
func lxcParams(a provision.Account) (url.Values, error) {
	tmpl := a.Product["template"]
	if tmpl == "" {
		return nil, errors.New("proxmox: create: product has no OS template")
	}
	storage, bridge := a.Product["storage"], a.Product["bridge"]
	if storage == "" {
		storage = "local-lvm"
	}
	if bridge == "" {
		bridge = "vmbr0"
	}
	if !validID(storage) || !validID(bridge) {
		return nil, fmt.Errorf("proxmox: create: invalid storage %q or bridge %q", storage, bridge)
	}
	p, err := resources(a)
	if err != nil {
		return nil, err
	}
	disk, err := number(a, "disk")
	if err != nil {
		return nil, err
	}
	if disk == 0 {
		disk = 8
	}
	p.Set("ostemplate", tmpl)
	p.Set("rootfs", storage+":"+strconv.Itoa(disk))
	p.Set("net0", "name=eth0,bridge="+bridge+",ip=dhcp")
	p.Set("unprivileged", "1")
	if a.Password != "" {
		p.Set("password", a.Password)
	}
	if a.Product.Bool("start") {
		p.Set("start", "1")
	}
	return p, nil
}

// cloneParams returns the clone call's path and parameters (except newid
// and name), and the configuration to apply to the clone.
func cloneParams(a provision.Account, node, user string) (path []string, p, cfg url.Values, err error) {
	src, err := strconv.Atoi(a.Product["clone"])
	if err != nil || src < 100 {
		return nil, nil, nil, fmt.Errorf("proxmox: create: invalid template VM id %q", a.Product["clone"])
	}
	p = url.Values{"full": {"1"}}
	if st := a.Product["storage"]; st != "" {
		if !validID(st) {
			return nil, nil, nil, fmt.Errorf("proxmox: create: invalid storage %q", st)
		}
		p.Set("storage", st)
	}
	if cfg, err = resources(a); err != nil {
		return nil, nil, nil, err
	}
	if a.Product.Bool("cloudinit") {
		cfg.Set("ciuser", user)
		cfg.Set("ipconfig0", "ip=dhcp")
		if a.Password != "" {
			cfg.Set("cipassword", a.Password)
		}
	}
	return []string{"nodes", node, QEMU, strconv.Itoa(src), "clone"}, p, cfg, nil
}

// clone runs the clone task, waits for it, then configures and starts the
// new VM. If a step after the clone fails, the clone is deleted again
// (best effort). If ctx ends while the clone is still running, the clone
// is left behind.
func (m *Module) clone(ctx context.Context, a provision.Account, g guest, path []string, p, cfg url.Values) error {
	var upid string
	if err := m.do(ctx, a.Server, http.MethodPost, path, p, &upid); err != nil {
		return err
	}
	if err := m.wait(ctx, a.Server, g.node, upid); err != nil {
		return err
	}
	var err error
	if len(cfg) > 0 {
		err = m.do(ctx, a.Server, http.MethodPut, g.path("config"), cfg, nil)
	}
	if err == nil && a.Product.Bool("start") {
		err = m.do(ctx, a.Server, http.MethodPost, g.path("status", "start"), url.Values{}, nil)
	}
	if err != nil {
		if derr := m.do(ctx, a.Server, http.MethodDelete, g.path(), url.Values{"purge": {"1"}}, nil); derr != nil {
			err = errors.Join(err, fmt.Errorf("proxmox: deleting VM %d after failed create: %w", g.id, derr))
		}
	}
	return err
}

// Suspend implements provision.Module by stopping the guest (a hard power
// off; Proxmox has no notion of a suspended account). The reason is not
// recorded. A guest that is already stopped is left alone.
func (m *Module) Suspend(ctx context.Context, a provision.Account, reason string) error {
	g, st, err := m.status(ctx, a)
	if err != nil || st.Status == "stopped" {
		return err
	}
	return m.do(ctx, a.Server, http.MethodPost, g.path("status", "stop"), url.Values{}, nil)
}

// Unsuspend implements provision.Module by starting the guest, if it is
// not running already.
func (m *Module) Unsuspend(ctx context.Context, a provision.Account) error {
	g, st, err := m.status(ctx, a)
	if err != nil || st.Status == "running" {
		return err
	}
	return m.do(ctx, a.Server, http.MethodPost, g.path("status", "start"), url.Values{}, nil)
}

// Terminate implements provision.Module: the guest is stopped (waiting for
// that), then deleted together with its disks and any backup/replication
// jobs referring to it (purge=1).
func (m *Module) Terminate(ctx context.Context, a provision.Account) error {
	g, st, err := m.status(ctx, a)
	if err != nil {
		return err
	}
	var upid string
	if st.Status != "stopped" {
		if err := m.do(ctx, a.Server, http.MethodPost, g.path("status", "stop"), url.Values{}, &upid); err != nil {
			return err
		}
		if err := m.wait(ctx, a.Server, g.node, upid); err != nil {
			return err
		}
	}
	return m.do(ctx, a.Server, http.MethodDelete, g.path(), url.Values{"purge": {"1"}}, nil)
}

// ChangePackage implements provision.Module by setting cores and memory.
// Disks are not resized: Proxmox cannot shrink them, and growing them is
// left to staff. Changes to a running guest may need a reboot to apply.
func (m *Module) ChangePackage(ctx context.Context, a provision.Account) error {
	g, err := guestOf(a)
	if err != nil {
		return err
	}
	p, err := resources(a)
	if err != nil || len(p) == 0 {
		return err
	}
	return m.do(ctx, a.Server, http.MethodPut, g.path("config"), p, nil)
}

// ChangePassword implements provision.Module for VMs with cloud-init, by
// setting cipassword; it applies when cloud-init next runs, normally at the
// next boot. Proxmox cannot change a container's or a plain VM's password
// from outside the guest: for those it returns provision.ErrNotSupported.
func (m *Module) ChangePassword(ctx context.Context, a provision.Account) error {
	g, err := guestOf(a)
	if err != nil {
		return err
	}
	if g.typ != QEMU || !a.Product.Bool("cloudinit") {
		return provision.ErrNotSupported
	}
	if a.Password == "" {
		return errors.New("proxmox: change password: empty password")
	}
	return m.do(ctx, a.Server, http.MethodPut, g.path("config"), url.Values{"cipassword": {a.Password}}, nil)
}

// Usage implements provision.UsageReporter from the guest's current
// status. Proxmox reports disk use only for containers; for VMs DiskMB is
// 0. Its traffic counters are since boot, not per period, so bandwidth is
// not reported.
func (m *Module) Usage(ctx context.Context, a provision.Account) (provision.Usage, error) {
	_, st, err := m.status(ctx, a)
	if err != nil {
		return provision.Usage{}, err
	}
	return provision.Usage{DiskMB: int64(st.Disk) >> 20, DiskLimitMB: int64(st.MaxDisk) >> 20}, nil
}

// guest identifies a container or VM.
type guest struct {
	node, typ string
	id        int
}

// path returns the API path of the guest, followed by elem.
func (g guest) path(elem ...string) []string {
	return append([]string{"nodes", g.node, g.typ, strconv.Itoa(g.id)}, elem...)
}

// guestOf reads the guest Create stored in a.Data.
func guestOf(a provision.Account) (guest, error) {
	g := guest{node: a.Data[DataNode], typ: a.Data[DataType]}
	id, err := strconv.Atoi(a.Data[DataVMID])
	if err != nil || id < 100 {
		return guest{}, fmt.Errorf("proxmox: service has no valid vmid (%q)", a.Data[DataVMID])
	}
	g.id = id
	if !validNode(g.node) || g.typ != LXC && g.typ != QEMU {
		return guest{}, fmt.Errorf("proxmox: service has invalid node %q or type %q", g.node, g.typ)
	}
	return g, nil
}

type status struct {
	Status  string  `json:"status"` // "running", "stopped"
	Disk    float64 `json:"disk"`
	MaxDisk float64 `json:"maxdisk"`
}

func (m *Module) status(ctx context.Context, a provision.Account) (guest, status, error) {
	g, err := guestOf(a)
	if err != nil {
		return guest{}, status{}, err
	}
	var st status
	err = m.do(ctx, a.Server, http.MethodGet, g.path("status", "current"), nil, &st)
	return g, st, err
}

// wait polls the task upid on node until it stops, and fails unless it
// ended "OK" (or with mere warnings).
func (m *Module) wait(ctx context.Context, s provision.Server, node, upid string) error {
	if !strings.HasPrefix(upid, "UPID:") || strings.ContainsAny(upid, "/?#%") {
		return fmt.Errorf("proxmox: bad task id %q", upid)
	}
	ctx, cancel := context.WithTimeout(ctx, maxWait)
	defer cancel()
	every := m.poll
	if every <= 0 {
		every = defaultPoll
	}
	tick := time.NewTicker(every)
	defer tick.Stop()
	for {
		var t struct {
			Status     string `json:"status"`
			ExitStatus string `json:"exitstatus"`
		}
		if err := m.do(ctx, s, http.MethodGet, []string{"nodes", node, "tasks", upid, "status"}, nil, &t); err != nil {
			return err
		}
		if t.Status == "stopped" {
			if t.ExitStatus == "OK" || strings.HasPrefix(t.ExitStatus, "WARNINGS") {
				return nil
			}
			return fmt.Errorf("proxmox: task %s failed: %s", upid, t.ExitStatus)
		}
		select {
		case <-ctx.Done():
			return fmt.Errorf("proxmox: waiting for task %s: %w", upid, ctx.Err())
		case <-tick.C:
		}
	}
}

// do calls the API at /api2/json/<path...> and decodes the "data" member
// of the answer into out (if not nil). Path elements are escaped one by
// one (and must not be empty, "." or ".."); p is the query for GET and
// DELETE, the form body otherwise.
func (m *Module) do(ctx context.Context, s provision.Server, method string, path []string, p url.Values, out any) error {
	op := method + " /" + strings.Join(path, "/")
	u, err := m.url(s)
	if err != nil {
		return fmt.Errorf("proxmox: %s: %w", op, err)
	}
	u = u.JoinPath("api2", "json")
	for _, e := range path {
		// PathEscape leaves dots alone, and JoinPath would resolve them.
		if e == "" || e == "." || e == ".." {
			return fmt.Errorf("proxmox: %s: invalid path element %q", op, e)
		}
		u = u.JoinPath(url.PathEscape(e))
	}
	var body io.Reader
	if method == http.MethodGet || method == http.MethodDelete {
		u.RawQuery = p.Encode()
	} else {
		body = strings.NewReader(p.Encode())
	}
	req, err := http.NewRequestWithContext(ctx, method, u.String(), body)
	if err != nil {
		return fmt.Errorf("proxmox: %s: %w", op, err)
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	req.Header.Set("Authorization", "PVEAPIToken="+s.Username+"="+s.Secret)
	resp, err := panel.Do(panel.Client(m.Client, s), req)
	if err != nil {
		return fmt.Errorf("proxmox: %s: %w", op, err)
	}
	var env struct {
		Data   json.RawMessage   `json:"data"`
		Errors map[string]string `json:"errors"`
	}
	jerr := json.Unmarshal(resp.Body, &env)
	if !resp.OK() {
		return &Error{Op: op, Status: resp.Status, Params: env.Errors}
	}
	if jerr != nil {
		return fmt.Errorf("proxmox: %s: decoding response: %w", op, jerr)
	}
	if out != nil {
		if err := json.Unmarshal(env.Data, out); err != nil {
			return fmt.Errorf("proxmox: %s: decoding data: %w", op, err)
		}
	}
	return nil
}

func (m *Module) url(s provision.Server) (*url.URL, error) {
	if m.base != nil {
		return m.base(s)
	}
	return panel.BaseURL(s, DefaultPort)
}

// resources returns the cores and memory settings that are set.
func resources(a provision.Account) (url.Values, error) {
	p := url.Values{}
	for _, k := range []string{"cores", "memory"} {
		n, err := number(a, k)
		if err != nil {
			return nil, err
		}
		if n > 0 {
			p.Set(k, strconv.Itoa(n))
		}
	}
	return p, nil
}

// number reads a positive integer setting (option over product); 0 if unset.
func number(a provision.Account, key string) (int, error) {
	v := panel.Param(a, key)
	if v == "" {
		return 0, nil
	}
	n, err := strconv.Atoi(v)
	if err != nil || n <= 0 || n > 1<<24 {
		return 0, fmt.Errorf("proxmox: invalid %s %q", key, v)
	}
	return n, nil
}

// jsonInt reads an integer that Proxmox may send as a number or a string.
func jsonInt(raw json.RawMessage) (int, error) {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return strconv.Atoi(s)
	}
	var n int
	err := json.Unmarshal(raw, &n)
	return n, err
}

// validNode reports whether s is a node name: one DNS label.
func validNode(s string) bool {
	return !strings.ContainsAny(s, ".:") && panel.ValidHost(s)
}

// validID reports whether s can be a storage or bridge id: it is pasted
// into property strings like "name=eth0,bridge=vmbr0", so no ',', '=', ':'.
func validID(s string) bool {
	if s == "" || len(s) > 64 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		alnum := 'a' <= c && c <= 'z' || 'A' <= c && c <= 'Z' || '0' <= c && c <= '9'
		punct := i > 0 && (c == '-' || c == '_' || c == '.')
		if !alnum && !punct {
			return false
		}
	}
	return true
}
