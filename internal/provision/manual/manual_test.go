package manual

import (
	"context"
	"testing"

	"github.com/nmnmcc/whm/internal/provision"
)

func TestEverythingSucceeds(t *testing.T) {
	ctx := context.Background()
	m := New()
	a := provision.Account{Username: "alice", Domain: "example.com"}
	r, err := m.Create(ctx, a)
	if err != nil || r.Username != "alice" {
		t.Fatalf("Create = %+v, %v; want username alice", r, err)
	}
	for name, err := range map[string]error{
		"Test":           m.Test(ctx, provision.Server{}),
		"Suspend":        m.Suspend(ctx, a, "overdue"),
		"Unsuspend":      m.Unsuspend(ctx, a),
		"Terminate":      m.Terminate(ctx, a),
		"ChangePackage":  m.ChangePackage(ctx, a),
		"ChangePassword": m.ChangePassword(ctx, a),
	} {
		if err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
}
