// Package directadmin provisions DirectAdmin user accounts through the
// legacy CMD_API_* interface.
//
// Requests authenticate with HTTP basic auth (the admin or reseller name
// and its password or login key). Commands that change state are POSTed
// with a urlencoded body; read-only ones are GETs. DirectAdmin answers in
// urlencoded form, "error=0&text=...&details=...", or for lists
// "list[]=a&list[]=b"; a non-zero error is returned as *Error. Rejected
// credentials produce an HTML login page rather than an API answer, which
// is reported as such.
package directadmin

import (
	"bytes"
	"context"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/internal/panel"
)

// DefaultPort is DirectAdmin's default port.
const DefaultPort = 2222

// Name rules: DirectAdmin's default maximum username length is 10;
// administrators can raise it, so explicit names may be up to 16.
const (
	maxUsername     = 16
	derivedUsername = 10
)

// Module talks to DirectAdmin. The zero value is usable; New is the usual way.
type Module struct {
	Client *http.Client
	// base overrides panel.BaseURL; tests point it at an httptest server.
	base func(provision.Server) (*url.URL, error)
}

var (
	_ provision.Module        = (*Module)(nil)
	_ provision.UsageReporter = (*Module)(nil)
)

// New returns a module whose client times out after 60 seconds.
func New() *Module { return &Module{Client: panel.NewClient()} }

// Error is a failure reported by DirectAdmin itself.
type Error struct {
	Cmd     string // e.g. "CMD_API_ACCOUNT_USER"
	Text    string
	Details string
}

// Error implements error.
func (e *Error) Error() string {
	s := "directadmin: " + e.Cmd + ": " + e.Text
	if e.Details != "" {
		s += ": " + e.Details
	}
	return s
}

// Name implements provision.Module.
func (*Module) Name() string { return "directadmin" }

// Label implements provision.Module.
func (*Module) Label() string { return "DirectAdmin" }

// ProductFields implements provision.Module.
func (*Module) ProductFields() []plugin.Field {
	return []plugin.Field{
		{Key: "package", Label: "Package", Kind: plugin.Text, Required: true,
			Description: "User package name as defined on the server."},
		{Key: "ip", Label: "IP address", Kind: plugin.Text,
			Description: "IP address to create accounts on; defaults to the server's IP."},
	}
}

// Test implements provision.Module by listing the users the login owns,
// which works for both admin and reseller logins.
func (m *Module) Test(ctx context.Context, s provision.Server) error {
	_, err := m.call(ctx, s, http.MethodGet, "CMD_API_SHOW_USERS", nil)
	return err
}

// Create implements provision.Module with CMD_API_ACCOUNT_USER. When
// a.Username is empty one is derived from the domain (see panel.Username),
// at most ten characters long.
func (m *Module) Create(ctx context.Context, a provision.Account) (provision.Result, error) {
	const cmd = "CMD_API_ACCOUNT_USER"
	if !panel.ValidDomain(a.Domain) {
		return provision.Result{}, fmt.Errorf("directadmin: %s: invalid domain %q", cmd, a.Domain)
	}
	user := a.Username
	if user == "" {
		user = panel.Username(a.Domain, derivedUsername)
	}
	if !panel.ValidUsername(user, maxUsername) {
		return provision.Result{}, fmt.Errorf("directadmin: %s: invalid username %q", cmd, user)
	}
	pkg := panel.Param(a, "package")
	if pkg == "" {
		return provision.Result{}, fmt.Errorf("directadmin: %s: product has no package", cmd)
	}
	if a.Client.Email == "" {
		return provision.Result{}, fmt.Errorf("directadmin: %s: client has no email address", cmd)
	}
	ip := a.Product["ip"]
	if ip == "" {
		ip = a.Server.IP
	}
	if ip == "" {
		return provision.Result{}, fmt.Errorf("directadmin: %s: no IP address in product or server", cmd)
	}
	_, err := m.call(ctx, a.Server, http.MethodPost, cmd, url.Values{
		"action":   {"create"},
		"add":      {"Submit"},
		"username": {user},
		"email":    {a.Client.Email},
		"passwd":   {a.Password},
		"passwd2":  {a.Password},
		"domain":   {a.Domain},
		"package":  {pkg},
		"ip":       {ip},
		"notify":   {"no"},
	})
	if err != nil {
		return provision.Result{}, err
	}
	return provision.Result{Username: user}, nil
}

// Suspend implements provision.Module. The legacy API takes no reason, so
// reason is ignored.
func (m *Module) Suspend(ctx context.Context, a provision.Account, reason string) error {
	return m.selectUser(ctx, a, url.Values{"location": {"CMD_SELECT_USERS"}, "suspend": {"Suspend"}})
}

// Unsuspend implements provision.Module.
func (m *Module) Unsuspend(ctx context.Context, a provision.Account) error {
	return m.selectUser(ctx, a, url.Values{"location": {"CMD_SELECT_USERS"}, "suspend": {"Unsuspend"}})
}

// Terminate implements provision.Module, deleting the user and its data.
func (m *Module) Terminate(ctx context.Context, a provision.Account) error {
	return m.selectUser(ctx, a, url.Values{"confirmed": {"Confirm"}, "delete": {"yes"}})
}

// ChangePackage implements provision.Module with CMD_API_MODIFY_USER.
func (m *Module) ChangePackage(ctx context.Context, a provision.Account) error {
	const cmd = "CMD_API_MODIFY_USER"
	if err := checkUser(cmd, a.Username); err != nil {
		return err
	}
	pkg := panel.Param(a, "package")
	if pkg == "" {
		return fmt.Errorf("directadmin: %s: product has no package", cmd)
	}
	_, err := m.call(ctx, a.Server, http.MethodPost, cmd, url.Values{
		"action": {"package"}, "user": {a.Username}, "package": {pkg},
	})
	return err
}

// ChangePassword implements provision.Module with CMD_API_USER_PASSWD.
func (m *Module) ChangePassword(ctx context.Context, a provision.Account) error {
	const cmd = "CMD_API_USER_PASSWD"
	if err := checkUser(cmd, a.Username); err != nil {
		return err
	}
	if a.Password == "" {
		return fmt.Errorf("directadmin: %s: empty password", cmd)
	}
	_, err := m.call(ctx, a.Server, http.MethodPost, cmd, url.Values{
		"username": {a.Username}, "passwd": {a.Password}, "passwd2": {a.Password},
	})
	return err
}

// Usage implements provision.UsageReporter: CMD_API_SHOW_USER_USAGE gives
// what is used and CMD_API_SHOW_USER_CONFIG the limits, both in megabytes.
// An "unlimited" limit is returned as 0.
func (m *Module) Usage(ctx context.Context, a provision.Account) (provision.Usage, error) {
	if err := checkUser("CMD_API_SHOW_USER_USAGE", a.Username); err != nil {
		return provision.Usage{}, err
	}
	q := url.Values{"user": {a.Username}}
	used, err := m.call(ctx, a.Server, http.MethodGet, "CMD_API_SHOW_USER_USAGE", q)
	if err != nil {
		return provision.Usage{}, err
	}
	limits, err := m.call(ctx, a.Server, http.MethodGet, "CMD_API_SHOW_USER_CONFIG", q)
	if err != nil {
		return provision.Usage{}, err
	}
	var u provision.Usage
	for _, f := range []struct {
		dst *int64
		v   url.Values
		key string
	}{
		{&u.DiskMB, used, "quota"},
		{&u.BandwidthMB, used, "bandwidth"},
		{&u.DiskLimitMB, limits, "quota"},
		{&u.BandwidthLimitMB, limits, "bandwidth"},
	} {
		if *f.dst, err = megabytes(f.v.Get(f.key)); err != nil {
			return provision.Usage{}, fmt.Errorf("directadmin: usage: %s: %w", f.key, err)
		}
	}
	return u, nil
}

// selectUser runs CMD_API_SELECT_USERS on a's user with the given action.
func (m *Module) selectUser(ctx context.Context, a provision.Account, p url.Values) error {
	const cmd = "CMD_API_SELECT_USERS"
	if err := checkUser(cmd, a.Username); err != nil {
		return err
	}
	p.Set("select0", a.Username)
	_, err := m.call(ctx, a.Server, http.MethodPost, cmd, p)
	return err
}

// call runs cmd (always a constant of this package) and returns the parsed
// answer. GET sends p as the query, POST as the body.
func (m *Module) call(ctx context.Context, s provision.Server, method, cmd string, p url.Values) (url.Values, error) {
	u, err := m.url(s)
	if err != nil {
		return nil, fmt.Errorf("directadmin: %s: %w", cmd, err)
	}
	u = u.JoinPath(url.PathEscape(cmd))
	var form io.Reader
	if method == http.MethodGet {
		u.RawQuery = p.Encode()
	} else {
		form = strings.NewReader(p.Encode())
	}
	req, err := http.NewRequestWithContext(ctx, method, u.String(), form)
	if err != nil {
		return nil, fmt.Errorf("directadmin: %s: %w", cmd, err)
	}
	if form != nil {
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	req.SetBasicAuth(s.Username, s.Secret)
	resp, err := panel.Do(panel.Client(m.Client, s), req)
	if err != nil {
		return nil, fmt.Errorf("directadmin: %s: %w", cmd, err)
	}
	if !resp.OK() {
		return nil, fmt.Errorf("directadmin: %s: HTTP %s", cmd, resp.Status)
	}
	body := bytes.TrimSpace(resp.Body)
	if bytes.HasPrefix(body, []byte("<")) || resp.Header.Get("X-DirectAdmin") == "unauthorized" {
		return nil, fmt.Errorf("directadmin: %s: got an HTML page, not an API answer (bad credentials?)", cmd)
	}
	v, err := url.ParseQuery(string(body))
	if err != nil && len(v) == 0 {
		return nil, fmt.Errorf("directadmin: %s: malformed answer: %w", cmd, err)
	}
	if e := v.Get("error"); e != "" && e != "0" {
		text := strings.TrimSpace(v.Get("text"))
		if text == "" {
			text = "error " + e
		}
		return nil, &Error{Cmd: cmd, Text: text, Details: strings.TrimSpace(v.Get("details"))}
	}
	return v, nil
}

func (m *Module) url(s provision.Server) (*url.URL, error) {
	if m.base != nil {
		return m.base(s)
	}
	return panel.BaseURL(s, DefaultPort)
}

func checkUser(cmd, u string) error {
	if !panel.ValidUsername(u, maxUsername) {
		return fmt.Errorf("directadmin: %s: invalid username %q", cmd, u)
	}
	return nil
}

// megabytes parses DirectAdmin's sizes: plain (possibly fractional)
// megabytes, with "unlimited" (and "") as 0.
func megabytes(s string) (int64, error) {
	if s == "" || s == "unlimited" {
		return 0, nil
	}
	f, err := strconv.ParseFloat(s, 64)
	if err != nil || !(f >= 0 && f < 1<<53) { // also rejects NaN and Inf
		return 0, fmt.Errorf("bad size %q", s)
	}
	return int64(f + 0.5), nil
}
