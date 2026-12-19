// Package registrar defines the contract with domain registrars.
package registrar

import (
	"context"
	"errors"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/plugin"
)

// ErrNotSupported is returned for operations a registrar lacks.
var ErrNotSupported = errors.New("registrar: operation not supported")

// ErrSentByEmail is returned by EPPCode when the registrar does not reveal
// the code but e-mails it to the registrant instead.
var ErrSentByEmail = errors.New("registrar: the code was e-mailed to the registrant")

// Contact is a registrant/admin/tech contact.
type Contact struct {
	FirstName, LastName, Company string
	Email, Phone                 string
	Address1, Address2           string
	City, State, Postcode        string
	Country                      string // ISO 3166-1 alpha-2
}

// Domain is the input to registration-type operations.
type Domain struct {
	Name         string // fully qualified, lower case, punycode
	Years        int
	Nameservers  []string
	EPPCode      string
	Registrant   Contact
	IDProtection bool
}

// Availability is the result of a check.
type Availability struct {
	Name      string `json:"name"`
	Available bool   `json:"available"`
	Premium   bool   `json:"premium"`
}

// Info is the registrar's view of a domain.
type Info struct {
	Expires     date.Date
	Status      string // "active", "expired", "transferred_away", "pending_transfer", ...
	Nameservers []string
	Locked      bool
}

// Registrar talks to one registrar API with the given configuration.
type Registrar interface {
	Name() string
	Label() string
	Fields() []plugin.Field
	Check(ctx context.Context, cfg plugin.Config, names []string) ([]Availability, error)
	Register(ctx context.Context, cfg plugin.Config, d Domain) error
	Transfer(ctx context.Context, cfg plugin.Config, d Domain) error
	Renew(ctx context.Context, cfg plugin.Config, name string, years int) error
	Info(ctx context.Context, cfg plugin.Config, name string) (Info, error)
	SetNameservers(ctx context.Context, cfg plugin.Config, name string, ns []string) error
	EPPCode(ctx context.Context, cfg plugin.Config, name string) (string, error)
	SetLock(ctx context.Context, cfg plugin.Config, name string, locked bool) error
}

// Registry maps names to registrars.
type Registry map[string]Registrar

// NewRegistry builds a registry.
func NewRegistry(rs ...Registrar) Registry {
	m := Registry{}
	for _, r := range rs {
		m[r.Name()] = r
	}
	return m
}
