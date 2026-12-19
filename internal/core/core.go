// Package core is the business kernel: every operation that changes money,
// services or tickets goes through here, in a database transaction, and
// leaves an audit trail. Slow or unreliable work (talking to control panels,
// registrars, payment processors, mail servers) is never done inside a
// transaction: it is enqueued as a job in the same transaction, so it
// happens if and only if the transaction commits, and is retried until it
// succeeds.
package core

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sync/atomic"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/riverqueue/river"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/mail"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/registrar"
	"github.com/nmnmcc/whm/internal/secret"
	"github.com/nmnmcc/whm/internal/store"
)

// Errors returned to callers; the web layer maps them to status codes.
var (
	ErrNotFound  = store.ErrNotFound
	ErrForbidden = errors.New("forbidden")
)

// UserError is an error whose message is safe and useful to show the user.
// Format and Args are kept apart so that the message can be translated.
type UserError struct {
	Format string
	Args   []any
}

func (e *UserError) Error() string { return fmt.Sprintf(e.Format, e.Args...) }

// Userf returns a UserError.
func Userf(format string, args ...any) error { return &UserError{format, args} }

// Actor identifies who performs an operation, for the audit log.
type Actor struct {
	Kind string // "system", "admin", "client", "gateway", "mail"
	ID   int64
	IP   string
}

// System is the actor for automated operations.
var System = Actor{Kind: "system"}

func (a Actor) String() string {
	if a.ID == 0 { // "system", "gateway", "mail"
		return a.Kind
	}
	return fmt.Sprintf("%s:%d", a.Kind, a.ID)
}

// Core holds the dependencies of the business operations.
type Core struct {
	DB         *pgxpool.Pool
	Jobs       *river.Client[pgx.Tx]
	Box        *secret.Box
	Mailer     mail.Mailer
	Modules    provision.Registry
	Registrars registrar.Registry
	Gateways   gateway.Registry
	Log        *slog.Logger
	BaseURL    string
	DataDir    string

	// Now returns the current time; tests replace it.
	Now func() time.Time

	settings atomic.Pointer[Settings]
}

// Options configures New.
type Options struct {
	DB         *pgxpool.Pool
	Box        *secret.Box
	Mailer     mail.Mailer
	Modules    provision.Registry
	Registrars registrar.Registry
	Gateways   gateway.Registry
	Log        *slog.Logger
	BaseURL    string
	DataDir    string
	Workers    int // 0: enqueue only, never execute jobs in this process
}

// New builds a Core and its job client. Call Start to begin processing jobs.
func New(ctx context.Context, o Options) (*Core, error) {
	c := &Core{DB: o.DB, Box: o.Box, Mailer: o.Mailer, Modules: o.Modules, Registrars: o.Registrars,
		Gateways: o.Gateways, Log: o.Log, BaseURL: o.BaseURL, DataDir: o.DataDir, Now: time.Now}
	if err := c.ReloadSettings(ctx); err != nil {
		return nil, err
	}
	jobs, err := newJobClient(c, o.Workers)
	if err != nil {
		return nil, err
	}
	c.Jobs = jobs
	return c, nil
}

// Start begins processing background jobs.
func (c *Core) Start(ctx context.Context) error { return c.Jobs.Start(ctx) }

// Stop waits for running jobs to finish.
func (c *Core) Stop(ctx context.Context) error { return c.Jobs.Stop(ctx) }

// Settings returns the current settings. The value is shared: do not
// modify it.
func (c *Core) Settings() *Settings { return c.settings.Load() }

// Location is the operator's time zone, in which billing days are counted.
func (c *Core) Location() *time.Location { return c.Settings().loc }

// Today is the current billing day.
func (c *Core) Today() date.Date { return date.Of(c.Now().In(c.Location())) }

// tx runs fn in a transaction.
func (c *Core) tx(ctx context.Context, fn func(pgx.Tx) error) error {
	return db.InTx(ctx, c.DB, fn)
}

// audit records an activity entry inside tx.
func (c *Core) audit(ctx context.Context, q db.Q, a Actor, clientID int64, format string, args ...any) error {
	var cid *int64
	if clientID != 0 {
		cid = &clientID
	}
	return store.LogActivity(ctx, q, a.String(), cid, a.IP, fmt.Sprintf(format, args...))
}

// Audit records an activity entry outside a transaction (e.g. logins).
func (c *Core) Audit(ctx context.Context, a Actor, clientID int64, format string, args ...any) {
	if err := c.audit(ctx, c.DB, a, clientID, format, args...); err != nil {
		c.Log.Error("audit log write failed", "err", err)
	}
}

// URL returns an absolute URL for path on the public site.
func (c *Core) URL(path string) string { return c.BaseURL + path }

func ptr[T any](v T) *T { return &v }
