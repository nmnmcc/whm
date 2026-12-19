// Package provision defines the contract between the billing core and the
// control panels that create hosting accounts (cPanel/WHM, DirectAdmin,
// Plesk, Proxmox, ...). A module is a thin, stateless HTTP client: the core
// owns scheduling, retries and state transitions; the module only talks to
// the panel.
package provision

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/nmnmcc/whm/internal/plugin"
)

// ErrNotSupported is returned by modules for operations their panel lacks.
var ErrNotSupported = errors.New("provision: operation not supported by module")

// Server is a panel endpoint with decrypted credentials.
type Server struct {
	ID          int64
	Hostname    string
	IP          string
	Port        int // 0 = module default
	Secure      bool
	Username    string
	Secret      string // password or API token
	Nameservers []string
}

// Client is the account holder, for panels that store contact details.
type Client struct {
	ID        int64
	FirstName string
	LastName  string
	Company   string
	Email     string
	Country   string
}

// Account is everything a module needs to act on one service.
type Account struct {
	ServiceID int64
	Server    Server
	Client    Client
	Domain    string
	Username  string
	Password  string
	// Product holds the product's module settings (Fields()).
	Product plugin.Config
	// Options are the client's configurable options keyed by module_key.
	Options map[string]string
	// Data is opaque state the module returned from earlier calls.
	Data map[string]string
}

// Result is returned by Create.
type Result struct {
	Username string            // as chosen or normalised by the panel
	Data     map[string]string // persisted into Account.Data
}

// Usage is resource usage, for modules that report it.
type Usage struct {
	DiskMB           int64     `json:"disk_mb"`
	DiskLimitMB      int64     `json:"disk_limit_mb"`
	BandwidthMB      int64     `json:"bandwidth_mb"`
	BandwidthLimitMB int64     `json:"bandwidth_limit_mb"`
	UpdatedAt        time.Time `json:"updated_at"`
}

// Module manages accounts on one kind of panel.
type Module interface {
	Name() string  // stable identifier stored in the database, e.g. "cpanel"
	Label() string // human readable
	// ProductFields describes per-product settings (package name, plan, ...).
	ProductFields() []plugin.Field
	Test(ctx context.Context, s Server) error
	Create(ctx context.Context, a Account) (Result, error)
	Suspend(ctx context.Context, a Account, reason string) error
	Unsuspend(ctx context.Context, a Account) error
	Terminate(ctx context.Context, a Account) error
	ChangePackage(ctx context.Context, a Account) error
	ChangePassword(ctx context.Context, a Account) error
}

// UsageReporter is implemented by modules that can report usage.
type UsageReporter interface {
	Usage(ctx context.Context, a Account) (Usage, error)
}

// SingleSignOn is implemented by modules that can mint a login URL.
type SingleSignOn interface {
	LoginURL(ctx context.Context, a Account) (string, error)
}

// Registry maps module names to implementations.
type Registry map[string]Module

// NewRegistry builds a registry from modules.
func NewRegistry(mods ...Module) Registry {
	r := Registry{}
	for _, m := range mods {
		r[m.Name()] = m
	}
	return r
}

// HTTPClient is the client modules should use: bounded time, no surprises.
// Panels commonly use self-signed certificates; modules decide per server
// whether to verify (Server.Secure) and must never silently downgrade.
func HTTPClient(timeout time.Duration) *http.Client {
	return &http.Client{Timeout: timeout}
}
