// Package gateway defines the contract with payment processors.
//
// Card data never reaches this system: gateways either redirect to a hosted
// page or exchange a stored token. The core records money only from events a
// gateway has verified (signed webhook, API confirmation), and transactions
// are keyed by (gateway, reference) so a replayed notification is harmless.
package gateway

import (
	"context"
	"errors"
	"net/http"

	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
)

// ErrNotSupported is returned for operations a gateway lacks.
var ErrNotSupported = errors.New("gateway: operation not supported")

// Invoice is what a gateway needs to collect a payment.
type Invoice struct {
	ID          int64
	Number      string
	Currency    string
	Decimals    int
	Balance     money.Amount // amount to collect, in minor units
	Description string
	ClientID    int64
	ClientEmail string
	ClientName  string
	ReturnURL   string // where to send the client afterwards
	CancelURL   string
	NotifyURL   string // this gateway's webhook endpoint
}

// EventKind distinguishes payments from refunds.
type EventKind string

const (
	Payment EventKind = "payment"
	Refund  EventKind = "refund"
)

// Event is a verified money movement reported by a gateway.
type Event struct {
	Kind      EventKind
	InvoiceID int64
	Ref       string // unique within the gateway
	ParentRef string // for refunds: the original payment
	Amount    money.Amount
	Fee       money.Amount
	Currency  string
	// PayMethod, when set, is a reusable token the client agreed to store.
	PayMethod *PayMethod
}

// PayMethod is a stored, gateway-side payment token.
type PayMethod struct {
	Token   string
	Label   string // "Visa •••• 4242"
	Expires string // MM/YY
}

// Checkout is what the client sees to pay: either a URL to redirect to or
// an HTML fragment (instructions, a form) to render on the invoice page.
type Checkout struct {
	RedirectURL string
	HTML        string // trusted: produced by the gateway from escaped data
}

// Gateway is implemented by every payment method.
type Gateway interface {
	Name() string
	Label() string
	Fields() []plugin.Field
	Checkout(ctx context.Context, cfg plugin.Config, inv Invoice) (Checkout, error)
}

// WebhookHandler is implemented by gateways that receive notifications.
// It must authenticate the request (signature, or by fetching the object
// back from the gateway API) before returning events.
type WebhookHandler interface {
	Webhook(ctx context.Context, cfg plugin.Config, r *http.Request) ([]Event, error)
}

// ReturnHandler is implemented by gateways that confirm payment when the
// client returns from the hosted page (e.g. PayPal order capture).
type ReturnHandler interface {
	Return(ctx context.Context, cfg plugin.Config, inv Invoice, r *http.Request) ([]Event, error)
}

// Capturer charges a stored payment method without the client present.
type Capturer interface {
	Capture(ctx context.Context, cfg plugin.Config, inv Invoice, pm PayMethod) (Event, error)
}

// Refunder returns money for a previous payment.
type Refunder interface {
	Refund(ctx context.Context, cfg plugin.Config, ref string, amount money.Amount, currency string) (Event, error)
}

// Registry maps names to gateways.
type Registry map[string]Gateway

// NewRegistry builds a registry.
func NewRegistry(gs ...Gateway) Registry {
	m := Registry{}
	for _, g := range gs {
		m[g.Name()] = g
	}
	return m
}
