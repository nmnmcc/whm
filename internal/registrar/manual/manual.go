// Package manual is the registrar for domains that staff register, transfer
// and renew by hand, at a registrar the system has no integration for.
//
// Its semantics follow from that division of labour. The billing system
// owns the order and the money; a person owns the registry action. So the
// order-shaped operations, Register, Transfer and Renew, succeed once the
// name is well formed: the order is accepted, and the caller is expected to
// raise a task for staff to carry it out. Everything that would have to
// report or change state at a registry (Check, Info, SetNameservers,
// EPPCode, SetLock) returns registrar.ErrNotSupported, because answering
// without asking a registry would be a lie the client cannot detect.
package manual

import (
	"context"
	"fmt"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/registrar"
)

// Registrar is the manual, no-automation registrar. The zero value is
// ready to use.
type Registrar struct{}

var _ registrar.Registrar = Registrar{}

// Name returns "manual".
func (Registrar) Name() string { return "manual" }

// Label returns the human-readable name.
func (Registrar) Label() string { return "Manual (handled by staff)" }

// Fields returns no fields: there is nothing to configure.
func (Registrar) Fields() []plugin.Field { return nil }

// Check returns registrar.ErrNotSupported: availability is unknown.
func (Registrar) Check(context.Context, plugin.Config, []string) ([]registrar.Availability, error) {
	return nil, fmt.Errorf("manual: check: %w", registrar.ErrNotSupported)
}

// Register accepts the order for staff to carry out.
func (Registrar) Register(_ context.Context, _ plugin.Config, d registrar.Domain) error {
	return accept("register", d.Name)
}

// Transfer accepts the order for staff to carry out.
func (Registrar) Transfer(_ context.Context, _ plugin.Config, d registrar.Domain) error {
	return accept("transfer", d.Name)
}

// Renew accepts the order for staff to carry out.
func (Registrar) Renew(_ context.Context, _ plugin.Config, name string, years int) error {
	if years < 1 {
		return fmt.Errorf("manual: renew %s: %d years", name, years)
	}
	return accept("renew", name)
}

// Info returns registrar.ErrNotSupported.
func (Registrar) Info(_ context.Context, _ plugin.Config, name string) (registrar.Info, error) {
	return registrar.Info{}, unsupported("info", name)
}

// SetNameservers returns registrar.ErrNotSupported.
func (Registrar) SetNameservers(_ context.Context, _ plugin.Config, name string, _ []string) error {
	return unsupported("set nameservers", name)
}

// EPPCode returns registrar.ErrNotSupported.
func (Registrar) EPPCode(_ context.Context, _ plugin.Config, name string) (string, error) {
	return "", unsupported("epp code", name)
}

// SetLock returns registrar.ErrNotSupported.
func (Registrar) SetLock(_ context.Context, _ plugin.Config, name string, _ bool) error {
	return unsupported("set lock", name)
}

func accept(op, name string) error {
	if err := registrar.CheckName(name); err != nil {
		return fmt.Errorf("manual: %s: %w", op, err)
	}
	return nil
}

func unsupported(op, name string) error {
	return fmt.Errorf("manual: %s %s: %w", op, name, registrar.ErrNotSupported)
}
