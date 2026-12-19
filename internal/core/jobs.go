package core

import (
	"context"
	"fmt"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/riverqueue/river"
	"github.com/riverqueue/river/riverdriver/riverpgxv5"
	"github.com/riverqueue/river/rivertype"

	"github.com/nmnmcc/whm/internal/db"
)

// Job kinds. Each job is small and identifies its subject by ID; the worker
// loads current state, so a job enqueued before a change acts on the truth.

// ProvisionArgs runs a provisioning module action on a service.
type ProvisionArgs struct {
	ServiceID int64  `json:"service_id" river:"unique"`
	Action    string `json:"action" river:"unique"`
	Reason    string `json:"reason,omitempty"`
}

// Kind implements river.JobArgs.
func (ProvisionArgs) Kind() string { return "provision" }

// DomainArgs runs a registrar action on a domain.
type DomainArgs struct {
	DomainID int64  `json:"domain_id" river:"unique"`
	Action   string `json:"action" river:"unique"`
}

// Kind implements river.JobArgs.
func (DomainArgs) Kind() string { return "domain" }

// EmailArgs renders and sends a template.
type EmailArgs struct {
	Template string            `json:"template"`
	ClientID int64             `json:"client_id,omitempty"`
	To       []string          `json:"to,omitempty"` // overrides the client's address (guests, staff)
	Refs     map[string]int64  `json:"refs,omitempty"`
	Vars     map[string]string `json:"vars,omitempty"`
}

// Kind implements river.JobArgs.
func (EmailArgs) Kind() string { return "email" }

// ChargeArgs captures an invoice from the client's stored payment method.
type ChargeArgs struct {
	InvoiceID int64 `json:"invoice_id" river:"unique"`
}

// Kind implements river.JobArgs.
func (ChargeArgs) Kind() string { return "charge" }

// DailyArgs runs the daily billing cycle.
type DailyArgs struct{}

// Kind implements river.JobArgs.
func (DailyArgs) Kind() string { return "daily" }

// unique deduplicates jobs with the same args that are not yet finished:
// asking twice to suspend a service while the first request waits is one
// request.
var unique = &river.InsertOpts{UniqueOpts: river.UniqueOpts{ByArgs: true, ByState: []rivertype.JobState{
	rivertype.JobStateAvailable, rivertype.JobStatePending, rivertype.JobStateRetryable, rivertype.JobStateRunning, rivertype.JobStateScheduled,
}}}

func (c *Core) enqueue(ctx context.Context, tx db.Tx, args river.JobArgs, opts *river.InsertOpts) error {
	_, err := c.Jobs.InsertTx(ctx, tx, args, opts)
	if err != nil {
		return fmt.Errorf("core: enqueue %s: %w", args.Kind(), err)
	}
	return nil
}

func (c *Core) enqueueProvision(ctx context.Context, tx db.Tx, serviceID int64, action, reason string) error {
	return c.enqueue(ctx, tx, ProvisionArgs{ServiceID: serviceID, Action: action, Reason: reason}, unique)
}

func (c *Core) enqueueDomain(ctx context.Context, tx db.Tx, domainID int64, action string) error {
	return c.enqueue(ctx, tx, DomainArgs{DomainID: domainID, Action: action}, unique)
}

// email enqueues a message in tx, so it is sent only if tx commits.
func (c *Core) email(ctx context.Context, tx db.Tx, a EmailArgs) error {
	return c.enqueue(ctx, tx, a, &river.InsertOpts{MaxAttempts: 10})
}

// RunDailyNow enqueues the daily billing run immediately.
func (c *Core) RunDailyNow(ctx context.Context) error {
	_, err := c.Jobs.Insert(ctx, DailyArgs{}, unique)
	return err
}

// dailyAt schedules a job at a fixed local hour every day.
type dailyAt struct {
	c *Core
}

func (d dailyAt) Next(t time.Time) time.Time {
	loc := d.c.Location()
	lt := t.In(loc)
	next := time.Date(lt.Year(), lt.Month(), lt.Day(), d.c.Settings().CronHour, 0, 0, 0, loc)
	if !next.After(lt) {
		next = next.AddDate(0, 0, 1)
	}
	return next
}

type provisionWorker struct {
	river.WorkerDefaults[ProvisionArgs]
	c *Core
}

func (w *provisionWorker) Work(ctx context.Context, j *river.Job[ProvisionArgs]) error {
	return w.c.RunModule(ctx, System, j.Args.ServiceID, j.Args.Action, j.Args.Reason)
}

func (w *provisionWorker) Timeout(*river.Job[ProvisionArgs]) time.Duration { return 5 * time.Minute }

type domainWorker struct {
	river.WorkerDefaults[DomainArgs]
	c *Core
}

func (w *domainWorker) Work(ctx context.Context, j *river.Job[DomainArgs]) error {
	return w.c.RunRegistrar(ctx, System, j.Args.DomainID, j.Args.Action)
}

type emailWorker struct {
	river.WorkerDefaults[EmailArgs]
	c *Core
}

func (w *emailWorker) Work(ctx context.Context, j *river.Job[EmailArgs]) error {
	return w.c.sendEmail(ctx, j.Args)
}

type chargeWorker struct {
	river.WorkerDefaults[ChargeArgs]
	c *Core
}

func (w *chargeWorker) Work(ctx context.Context, j *river.Job[ChargeArgs]) error {
	return w.c.Capture(ctx, System, j.Args.InvoiceID)
}

// Captures must never be retried blindly: a timeout may hide a success.
// The gateway's own idempotency plus our (gateway, ref) key protect us, but
// one attempt per daily run is the conservative choice.
func (w *chargeWorker) NextRetry(*river.Job[ChargeArgs]) time.Time {
	return time.Now().Add(24 * time.Hour)
}

type dailyWorker struct {
	river.WorkerDefaults[DailyArgs]
	c *Core
}

func (w *dailyWorker) Work(ctx context.Context, j *river.Job[DailyArgs]) error {
	return w.c.Daily(ctx)
}

func (w *dailyWorker) Timeout(*river.Job[DailyArgs]) time.Duration { return time.Hour }

func newJobClient(c *Core, workers int) (*river.Client[pgx.Tx], error) {
	ws := river.NewWorkers()
	river.AddWorker(ws, &provisionWorker{c: c})
	river.AddWorker(ws, &domainWorker{c: c})
	river.AddWorker(ws, &emailWorker{c: c})
	river.AddWorker(ws, &chargeWorker{c: c})
	river.AddWorker(ws, &dailyWorker{c: c})
	cfg := &river.Config{
		Logger:                      c.Log,
		Workers:                     ws,
		MaxAttempts:                 8,
		CompletedJobRetentionPeriod: time.Hour, // job args may hold reset links
	}
	if workers > 0 {
		cfg.Queues = map[string]river.QueueConfig{river.QueueDefault: {MaxWorkers: workers}}
		cfg.PeriodicJobs = []*river.PeriodicJob{
			river.NewPeriodicJob(dailyAt{c}, func() (river.JobArgs, *river.InsertOpts) { return DailyArgs{}, unique }, nil),
		}
	}
	return river.NewClient(riverpgxv5.New(c.DB), cfg)
}
