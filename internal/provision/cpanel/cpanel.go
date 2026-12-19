// Package cpanel provisions cPanel accounts through WHM API 1, the JSON
// interface WHM serves at /json-api/<function>?api.version=1.
//
// Every call is a POST with the parameters in a urlencoded body, so
// passwords never appear in URLs (and therefore never in *url.Error
// messages or proxy logs). WHM authenticates the request with an API token:
//
//	Authorization: whm <username>:<token>
//
// and reports the outcome in metadata.result (1 = success) with a
// human-readable metadata.reason, which this package returns as *Error.
package cpanel

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/internal/panel"
)

// DefaultPort is WHM's TLS port.
const DefaultPort = 2087

// Name rules. cPanel accepts up to 16 characters, but names derived from a
// domain are kept to 8 — the historical limit, still the safe choice for
// MySQL database prefixes.
const (
	maxUsername     = 16
	derivedUsername = 8
)

// Module talks to WHM. The zero value is usable; New is the usual way.
type Module struct {
	Client *http.Client
	// base overrides panel.BaseURL; tests point it at an httptest server.
	base func(provision.Server) (*url.URL, error)
}

var (
	_ provision.Module        = (*Module)(nil)
	_ provision.UsageReporter = (*Module)(nil)
	_ provision.SingleSignOn  = (*Module)(nil)
)

// New returns a module whose client times out after 60 seconds.
func New() *Module { return &Module{Client: panel.NewClient()} }

// Error is a failure reported by WHM itself.
type Error struct {
	Func   string // WHM API function, e.g. "createacct"
	Reason string // metadata.reason
}

// Error implements error.
func (e *Error) Error() string { return "cpanel: " + e.Func + ": " + e.Reason }

// Name implements provision.Module.
func (*Module) Name() string { return "cpanel" }

// Label implements provision.Module.
func (*Module) Label() string { return "cPanel & WHM" }

// ProductFields implements provision.Module.
func (*Module) ProductFields() []plugin.Field {
	return []plugin.Field{
		{Key: "package", Label: "Package", Kind: plugin.Text, Required: true,
			Description: "WHM package (plan) name, including any reseller prefix, e.g. reseller_basic."},
		{Key: "dedicated_ip", Label: "Dedicated IP", Kind: plugin.Bool,
			Description: "Assign the account a free dedicated IP address."},
		{Key: "reseller", Label: "Reseller account", Kind: plugin.Bool,
			Description: "Grant the new account reseller privileges."},
	}
}

// Test implements provision.Module by asking WHM for its version.
func (m *Module) Test(ctx context.Context, s provision.Server) error {
	var v struct {
		Version string `json:"version"`
	}
	if err := m.call(ctx, s, "version", nil, &v); err != nil {
		return err
	}
	if v.Version == "" {
		return fmt.Errorf("cpanel: version: empty version in response")
	}
	return nil
}

// Create implements provision.Module with createacct. When a.Username is
// empty one is derived from the domain (see panel.Username): at most eight
// lower-case letters and digits, starting with a letter, and — because
// cPanel reserves the prefix — never starting with "test" (such names get
// a leading "u").
func (m *Module) Create(ctx context.Context, a provision.Account) (provision.Result, error) {
	if !panel.ValidDomain(a.Domain) {
		return provision.Result{}, fmt.Errorf("cpanel: createacct: invalid domain %q", a.Domain)
	}
	user := a.Username
	if user == "" {
		user = deriveUsername(a.Domain)
	}
	if err := checkUser(user); err != nil {
		return provision.Result{}, fmt.Errorf("cpanel: createacct: %w", err)
	}
	pkg := panel.Param(a, "package")
	if pkg == "" {
		return provision.Result{}, fmt.Errorf("cpanel: createacct: product has no package")
	}
	p := url.Values{
		"username": {user},
		"domain":   {a.Domain},
		"plan":     {pkg},
		"password": {a.Password},
	}
	if a.Client.Email != "" {
		p.Set("contactemail", a.Client.Email)
	}
	if a.Product.Bool("dedicated_ip") {
		p.Set("ip", "y")
	}
	if a.Product.Bool("reseller") {
		p.Set("reseller", "1")
	}
	if err := m.call(ctx, a.Server, "createacct", p, nil); err != nil {
		return provision.Result{}, err
	}
	return provision.Result{Username: user}, nil
}

// Suspend implements provision.Module with suspendacct.
func (m *Module) Suspend(ctx context.Context, a provision.Account, reason string) error {
	p, err := userParams("suspendacct", "user", a)
	if err != nil {
		return err
	}
	if reason != "" {
		p.Set("reason", reason)
	}
	return m.call(ctx, a.Server, "suspendacct", p, nil)
}

// Unsuspend implements provision.Module with unsuspendacct.
func (m *Module) Unsuspend(ctx context.Context, a provision.Account) error {
	p, err := userParams("unsuspendacct", "user", a)
	if err != nil {
		return err
	}
	return m.call(ctx, a.Server, "unsuspendacct", p, nil)
}

// Terminate implements provision.Module with removeacct.
func (m *Module) Terminate(ctx context.Context, a provision.Account) error {
	p, err := userParams("removeacct", "username", a)
	if err != nil {
		return err
	}
	return m.call(ctx, a.Server, "removeacct", p, nil)
}

// ChangePackage implements provision.Module with changepackage.
func (m *Module) ChangePackage(ctx context.Context, a provision.Account) error {
	p, err := userParams("changepackage", "user", a)
	if err != nil {
		return err
	}
	pkg := panel.Param(a, "package")
	if pkg == "" {
		return fmt.Errorf("cpanel: changepackage: product has no package")
	}
	p.Set("pkg", pkg)
	return m.call(ctx, a.Server, "changepackage", p, nil)
}

// ChangePassword implements provision.Module with passwd.
func (m *Module) ChangePassword(ctx context.Context, a provision.Account) error {
	p, err := userParams("passwd", "user", a)
	if err != nil {
		return err
	}
	if a.Password == "" {
		return fmt.Errorf("cpanel: passwd: empty password")
	}
	p.Set("password", a.Password)
	return m.call(ctx, a.Server, "passwd", p, nil)
}

// Usage implements provision.UsageReporter with accountsummary. WHM
// reports disk in megabytes; an "unlimited" limit is returned as 0.
// Bandwidth is not part of accountsummary and is left at 0.
func (m *Module) Usage(ctx context.Context, a provision.Account) (provision.Usage, error) {
	p, err := userParams("accountsummary", "user", a)
	if err != nil {
		return provision.Usage{}, err
	}
	var d struct {
		Acct []struct {
			DiskUsed  string `json:"diskused"`
			DiskLimit string `json:"disklimit"`
		} `json:"acct"`
	}
	if err := m.call(ctx, a.Server, "accountsummary", p, &d); err != nil {
		return provision.Usage{}, err
	}
	if len(d.Acct) != 1 {
		return provision.Usage{}, fmt.Errorf("cpanel: accountsummary: %d accounts in response, want 1", len(d.Acct))
	}
	used, err := megabytes(d.Acct[0].DiskUsed)
	if err != nil {
		return provision.Usage{}, fmt.Errorf("cpanel: accountsummary: diskused: %w", err)
	}
	limit, err := megabytes(d.Acct[0].DiskLimit)
	if err != nil {
		return provision.Usage{}, fmt.Errorf("cpanel: accountsummary: disklimit: %w", err)
	}
	return provision.Usage{DiskMB: used, DiskLimitMB: limit}, nil
}

// LoginURL implements provision.SingleSignOn with create_user_session: a
// one-time URL that logs the client into cPanel.
func (m *Module) LoginURL(ctx context.Context, a provision.Account) (string, error) {
	p, err := userParams("create_user_session", "user", a)
	if err != nil {
		return "", err
	}
	p.Set("service", "cpaneld")
	var d struct {
		URL string `json:"url"`
	}
	if err := m.call(ctx, a.Server, "create_user_session", p, &d); err != nil {
		return "", err
	}
	if u, err := url.Parse(d.URL); err != nil || u.Scheme != "https" && u.Scheme != "http" {
		return "", fmt.Errorf("cpanel: create_user_session: malformed url in response")
	}
	return d.URL, nil
}

// call runs WHM API 1 function fn and decodes its data into out (if not
// nil). fn is always a constant of this package, never user input.
func (m *Module) call(ctx context.Context, s provision.Server, fn string, p url.Values, out any) error {
	u, err := m.url(s)
	if err != nil {
		return fmt.Errorf("cpanel: %s: %w", fn, err)
	}
	u = u.JoinPath("json-api", url.PathEscape(fn))
	u.RawQuery = "api.version=1"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.String(), strings.NewReader(p.Encode()))
	if err != nil {
		return fmt.Errorf("cpanel: %s: %w", fn, err)
	}
	user := s.Username
	if user == "" {
		user = "root"
	}
	req.Header.Set("Authorization", "whm "+user+":"+s.Secret)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	resp, err := panel.Do(panel.Client(m.Client, s), req)
	if err != nil {
		return fmt.Errorf("cpanel: %s: %w", fn, err)
	}
	var env struct {
		Metadata struct {
			Result int    `json:"result"`
			Reason string `json:"reason"`
		} `json:"metadata"`
		Data json.RawMessage `json:"data"`
	}
	if err := json.Unmarshal(resp.Body, &env); err != nil {
		if !resp.OK() {
			return fmt.Errorf("cpanel: %s: HTTP %s", fn, resp.Status)
		}
		return fmt.Errorf("cpanel: %s: decoding response: %w", fn, err)
	}
	if env.Metadata.Result != 1 {
		reason := env.Metadata.Reason
		switch {
		case reason != "":
		case !resp.OK():
			reason = "HTTP " + resp.Status
		default:
			reason = "no result in response"
		}
		return &Error{Func: fn, Reason: reason}
	}
	if out != nil {
		if err := json.Unmarshal(env.Data, out); err != nil {
			return fmt.Errorf("cpanel: %s: decoding data: %w", fn, err)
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

// userParams validates a.Username and returns it as parameter key.
func userParams(fn, key string, a provision.Account) (url.Values, error) {
	if err := checkUser(a.Username); err != nil {
		return nil, fmt.Errorf("cpanel: %s: %w", fn, err)
	}
	return url.Values{key: {a.Username}}, nil
}

func checkUser(u string) error {
	if !panel.ValidUsername(u, maxUsername) {
		return fmt.Errorf("invalid username %q", u)
	}
	return nil
}

func deriveUsername(domain string) string {
	u := panel.Username(domain, derivedUsername)
	if strings.HasPrefix(u, "test") {
		u = "u" + u
		u = u[:min(len(u), derivedUsername)]
	}
	return u
}

// megabytes parses WHM's sizes: "512M", "2G", "100" (megabytes);
// "unlimited" (and "") is 0.
func megabytes(s string) (int64, error) {
	if s == "" || s == "unlimited" {
		return 0, nil
	}
	num, mul := s, 1.0
	switch s[len(s)-1] {
	case 'K', 'k':
		num, mul = s[:len(s)-1], 1.0/1024
	case 'M', 'm':
		num = s[:len(s)-1]
	case 'G', 'g':
		num, mul = s[:len(s)-1], 1024
	case 'T', 't':
		num, mul = s[:len(s)-1], 1024*1024
	}
	f, err := strconv.ParseFloat(num, 64)
	if err != nil || !(f >= 0 && f*mul < 1<<53) { // also rejects NaN and Inf
		return 0, fmt.Errorf("bad size %q", s)
	}
	return int64(f*mul + 0.5), nil
}
