package core

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/riverqueue/river"
	"github.com/riverqueue/river/rivertype"
)

// FailedJob is background work that failed and waits for a retry, or has
// used up its attempts.
type FailedJob struct {
	ID        int64      `json:"id"`
	Kind      string     `json:"kind"`
	Subject   string     `json:"subject"`
	Error     string     `json:"error"`
	Attempt   int        `json:"attempt"`
	Max       int        `json:"max_attempts"`
	NextRetry *time.Time `json:"next_retry"` // nil when given up
	FailedAt  time.Time  `json:"failed_at"`
}

// FailedJobs lists failed background work, newest first.
func (c *Core) FailedJobs(ctx context.Context) ([]FailedJob, error) {
	res, err := c.Jobs.JobList(ctx, river.NewJobListParams().First(200).
		States(rivertype.JobStateRetryable, rivertype.JobStateDiscarded).OrderBy(river.JobListOrderByID, river.SortOrderDesc))
	if err != nil {
		return nil, err
	}
	out := make([]FailedJob, 0, len(res.Jobs))
	for _, j := range res.Jobs {
		f := FailedJob{ID: j.ID, Kind: j.Kind, Subject: jobSubject(j.EncodedArgs), Attempt: j.Attempt, Max: j.MaxAttempts, FailedAt: j.CreatedAt}
		if n := len(j.Errors); n > 0 {
			f.Error, f.FailedAt = j.Errors[n-1].Error, j.Errors[n-1].At
		}
		if j.State == rivertype.JobStateRetryable {
			f.NextRetry = &j.ScheduledAt
		}
		out = append(out, f)
	}
	return out, nil
}

// jobSubject tells what a job is about. Only identifiers are shown: the
// arguments of a mail job may contain a password reset link.
func jobSubject(args []byte) string {
	var m map[string]any
	if json.Unmarshal(args, &m) != nil {
		return ""
	}
	var parts []string
	for _, k := range []string{"template", "action", "service_id", "domain_id", "invoice_id", "client_id"} {
		if v, ok := m[k]; ok {
			parts = append(parts, fmt.Sprintf("%s %v", strings.TrimSuffix(k, "_id"), v))
		}
	}
	return strings.Join(parts, ", ")
}

// RetryJob runs a failed job again now.
func (c *Core) RetryJob(ctx context.Context, a Actor, id int64) error {
	j, err := c.Jobs.JobRetry(ctx, id)
	if errors.Is(err, rivertype.ErrNotFound) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	c.Audit(ctx, a, 0, "Retried background job %d (%s)", id, j.Kind)
	return nil
}

// DropJob gives up on a failed job.
func (c *Core) DropJob(ctx context.Context, a Actor, id int64) error {
	j, err := c.Jobs.JobDelete(ctx, id)
	if errors.Is(err, rivertype.ErrNotFound) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	c.Audit(ctx, a, 0, "Dropped background job %d (%s)", id, j.Kind)
	return nil
}
