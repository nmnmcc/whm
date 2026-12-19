// Package banktransfer is the offline payment method: the client is shown
// the operator's bank details and a payment reference, and staff record the
// payment by hand when it arrives. Nothing here ever reports money received.
package banktransfer

import (
	"context"
	"fmt"
	"html/template"
	"strconv"
	"strings"

	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/plugin"
)

// Gateway implements gateway.Gateway. The zero value is ready to use.
type Gateway struct{}

// New returns the bank transfer gateway.
func New() *Gateway { return &Gateway{} }

// Name implements gateway.Gateway.
func (*Gateway) Name() string { return "banktransfer" }

// Label implements gateway.Gateway.
func (*Gateway) Label() string { return "Bank Transfer" }

// Fields implements gateway.Gateway.
func (*Gateway) Fields() []plugin.Field {
	return []plugin.Field{{
		Key:         "instructions",
		Label:       "Instructions",
		Kind:        plugin.TextArea,
		Required:    true,
		Description: "Bank name, account holder, IBAN/account number and any other details the client needs.",
	}}
}

var page = template.Must(template.New("banktransfer").Parse(`<div class="gateway-banktransfer">
<p class="instructions">{{range $i, $l := .Lines}}{{if $i}}<br>{{end}}{{$l}}{{end}}</p>
<dl class="reference">
<dt>Payment reference</dt><dd>{{.Reference}}</dd>
<dt>Amount</dt><dd>{{.Amount}} {{.Currency}}</dd>
</dl>
</div>`))

// Checkout implements gateway.Gateway: it renders the instructions, with
// the invoice number as the payment reference and the balance due.
func (*Gateway) Checkout(_ context.Context, cfg plugin.Config, inv gateway.Invoice) (gateway.Checkout, error) {
	if err := inv.Check(); err != nil {
		return gateway.Checkout{}, err
	}
	ref := inv.Number
	if ref == "" {
		ref = strconv.FormatInt(inv.ID, 10)
	}
	text := strings.ReplaceAll(strings.TrimSpace(cfg["instructions"]), "\r\n", "\n")
	data := struct {
		Lines                       []string
		Reference, Amount, Currency string
	}{
		Lines:     strings.Split(strings.ReplaceAll(text, "\r", "\n"), "\n"),
		Reference: ref,
		Amount:    inv.Balance.Format(inv.Decimals),
		Currency:  strings.ToUpper(inv.Currency),
	}
	var b strings.Builder
	if err := page.Execute(&b, data); err != nil {
		return gateway.Checkout{}, fmt.Errorf("banktransfer: %w", err)
	}
	return gateway.Checkout{HTML: b.String()}, nil
}
