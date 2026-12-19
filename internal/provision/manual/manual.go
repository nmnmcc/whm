// Package manual is the provisioning module for products set up by hand,
// or not at all: every operation succeeds without doing anything, leaving
// the work (if any) to staff.
package manual

import (
	"context"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
)

// Module is the do-nothing module. Its zero value is ready to use.
type Module struct{}

var _ provision.Module = (*Module)(nil)

// New returns the module.
func New() *Module { return &Module{} }

// Name implements provision.Module.
func (Module) Name() string { return "manual" }

// Label implements provision.Module.
func (Module) Label() string { return "None (manual setup)" }

// ProductFields implements provision.Module; there are no settings.
func (Module) ProductFields() []plugin.Field { return nil }

// Test implements provision.Module.
func (Module) Test(context.Context, provision.Server) error { return nil }

// Create implements provision.Module, returning the username unchanged.
func (Module) Create(_ context.Context, a provision.Account) (provision.Result, error) {
	return provision.Result{Username: a.Username}, nil
}

// Suspend implements provision.Module.
func (Module) Suspend(context.Context, provision.Account, string) error { return nil }

// Unsuspend implements provision.Module.
func (Module) Unsuspend(context.Context, provision.Account) error { return nil }

// Terminate implements provision.Module.
func (Module) Terminate(context.Context, provision.Account) error { return nil }

// ChangePackage implements provision.Module.
func (Module) ChangePackage(context.Context, provision.Account) error { return nil }

// ChangePassword implements provision.Module.
func (Module) ChangePassword(context.Context, provision.Account) error { return nil }
