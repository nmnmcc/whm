package core

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/store"
)

// EnabledGateway is a gateway the operator has turned on.
type EnabledGateway struct {
	gateway.Gateway
	Config plugin.Config
}

// gateway returns an enabled gateway with its configuration.
func (c *Core) gateway(ctx context.Context, name string) (EnabledGateway, error) {
	g, ok := c.Gateways[name]
	if !ok {
		return EnabledGateway{}, ErrNotFound
	}
	st, err := c.PluginConfig(ctx, c.DB, "gateway", name, g.Fields())
	if err != nil {
		return EnabledGateway{}, err
	}
	if !st.Enabled {
		return EnabledGateway{}, ErrNotFound
	}
	return EnabledGateway{g, st.Config}, nil
}

// EnabledGateways lists the gateways clients may pay with.
func (c *Core) EnabledGateways(ctx context.Context) []EnabledGateway {
	var out []EnabledGateway
	for name := range c.Gateways {
		if g, err := c.gateway(ctx, name); err == nil {
			out = append(out, g)
		}
	}
	sortBy(out, func(g EnabledGateway) string { return g.Label() })
	return out
}

// gatewayInvoice builds the gateway's view of an invoice.
func (c *Core) gatewayInvoice(ctx context.Context, inv store.Invoice, gwName string) (gateway.Invoice, error) {
	cl, err := store.GetClient(ctx, c.DB, inv.ClientID)
	if err != nil {
		return gateway.Invoice{}, err
	}
	cur, err := c.Currency(ctx, inv.Currency)
	if err != nil {
		return gateway.Invoice{}, err
	}
	path := fmt.Sprintf("/invoices/%d", inv.ID)
	return gateway.Invoice{ID: inv.ID, Number: inv.Ref(), Currency: inv.Currency, Decimals: int(cur.Decimals),
		Balance: inv.Balance(), Description: c.Settings().CompanyName + " invoice " + inv.Ref(),
		ClientID: cl.ID, ClientEmail: cl.Email, ClientName: cl.Name(),
		ReturnURL: c.URL(path + "/return/" + gwName), CancelURL: c.URL(path),
		NotifyURL: c.URL("/gateway/" + gwName + "/webhook")}, nil
}

// Checkout starts a payment of an invoice with a gateway.
func (c *Core) Checkout(ctx context.Context, invoiceID int64, gwName string) (gateway.Checkout, error) {
	g, err := c.gateway(ctx, gwName)
	if err != nil {
		return gateway.Checkout{}, Userf("that payment method is not available")
	}
	inv, err := store.GetInvoice(ctx, c.DB, invoiceID)
	if err != nil {
		return gateway.Checkout{}, err
	}
	if inv.Status != InvoiceUnpaid || inv.Balance() == 0 {
		return gateway.Checkout{}, Userf("this invoice is not awaiting payment")
	}
	gi, err := c.gatewayInvoice(ctx, inv, gwName)
	if err != nil {
		return gateway.Checkout{}, err
	}
	return g.Checkout(ctx, g.Config, gi)
}

// GatewayReturn confirms a payment when the client comes back from a
// hosted payment page.
func (c *Core) GatewayReturn(ctx context.Context, invoiceID int64, gwName string, r *http.Request) error {
	g, err := c.gateway(ctx, gwName)
	if err != nil {
		return err
	}
	rh, ok := g.Gateway.(gateway.ReturnHandler)
	if !ok {
		return nil // confirmation arrives by webhook
	}
	inv, err := store.GetInvoice(ctx, c.DB, invoiceID)
	if err != nil {
		return err
	}
	gi, err := c.gatewayInvoice(ctx, inv, gwName)
	if err != nil {
		return err
	}
	evs, err := rh.Return(ctx, g.Config, gi, r)
	if errors.Is(err, gateway.ErrPending) {
		return Userf("your payment is being processed; the invoice will update once it clears")
	}
	if err != nil {
		return err
	}
	return c.applyEvents(ctx, gwName, evs)
}

// GatewayWebhook processes a gateway notification.
func (c *Core) GatewayWebhook(ctx context.Context, gwName string, r *http.Request) error {
	g, err := c.gateway(ctx, gwName)
	if err != nil {
		return err
	}
	wh, ok := g.Gateway.(gateway.WebhookHandler)
	if !ok {
		return ErrNotFound
	}
	evs, err := wh.Webhook(ctx, g.Config, r)
	if err != nil {
		return err
	}
	return c.applyEvents(ctx, gwName, evs)
}

func (c *Core) applyEvents(ctx context.Context, gwName string, evs []gateway.Event) error {
	a := Actor{Kind: "gateway"}
	var errs []error
	for _, ev := range evs {
		switch ev.Kind {
		case gateway.Payment:
			inv, err := store.GetInvoice(ctx, c.DB, ev.InvoiceID)
			if err != nil {
				errs = append(errs, fmt.Errorf("payment %s for unknown invoice %d: %w", ev.Ref, ev.InvoiceID, err))
				continue
			}
			if _, err := c.ApplyPayment(ctx, a, PaymentInput{InvoiceID: ev.InvoiceID, Gateway: gwName, Ref: ev.Ref,
				Amount: ev.Amount, Fee: ev.Fee, Currency: ev.Currency}); err != nil {
				errs = append(errs, err)
				continue
			}
			if ev.PayMethod != nil {
				if _, err := store.SavePayMethod(ctx, c.DB, store.PayMethod{ClientID: inv.ClientID, Gateway: gwName,
					Token: ev.PayMethod.Token, Label: ev.PayMethod.Label, Expires: ev.PayMethod.Expires}); err != nil {
					errs = append(errs, err)
				}
			}
		case gateway.Refund:
			parent, err := store.GetTransactionByRef(ctx, c.DB, gwName, ev.ParentRef)
			if err != nil {
				errs = append(errs, fmt.Errorf("refund %s of unknown payment %s: %w", ev.Ref, ev.ParentRef, err))
				continue
			}
			if err := c.recordRefund(ctx, a, parent, ev.Amount, gwName, ev.Ref, false); err != nil {
				var ue *UserError
				if !errors.As(err, &ue) { // over-refund notices are not retried
					errs = append(errs, err)
				}
			}
		}
	}
	return errors.Join(errs...)
}

// gatewayRefund asks the gateway to return money and gives its reference.
func (c *Core) gatewayRefund(ctx context.Context, t store.Transaction, amount money.Amount) (string, error) {
	g, err := c.gateway(ctx, t.Gateway)
	if err != nil {
		return "", Userf("gateway %s is not available; refund to credit or record an external refund", t.Gateway)
	}
	rf, ok := g.Gateway.(gateway.Refunder)
	if !ok {
		return "", Userf("%s cannot refund automatically; record the refund reference instead", g.Label())
	}
	ev, err := rf.Refund(ctx, g.Config, t.GatewayRef, amount, t.Currency)
	if err != nil {
		return "", fmt.Errorf("refund via %s: %w", t.Gateway, err)
	}
	return ev.Ref, nil
}

// Capture charges an unpaid invoice to the client's stored payment method.
func (c *Core) Capture(ctx context.Context, a Actor, invoiceID int64) error {
	inv, err := store.GetInvoice(ctx, c.DB, invoiceID)
	if err != nil {
		return err
	}
	if inv.Status != InvoiceUnpaid || inv.Balance() == 0 {
		return nil
	}
	pm, err := store.DefaultPayMethod(ctx, c.DB, inv.ClientID)
	if errors.Is(err, store.ErrNotFound) {
		return nil // nothing stored: client pays by hand
	}
	if err != nil {
		return err
	}
	g, err := c.gateway(ctx, pm.Gateway)
	if errors.Is(err, ErrNotFound) {
		return nil // gateway removed or disabled since: client pays by hand
	}
	if err != nil {
		return err
	}
	cp, ok := g.Gateway.(gateway.Capturer)
	if !ok {
		return nil
	}
	gi, err := c.gatewayInvoice(ctx, inv, pm.Gateway)
	if err != nil {
		return err
	}
	ev, err := cp.Capture(ctx, g.Config, gi, gateway.PayMethod{Token: pm.Token, Label: pm.Label, Expires: pm.Expires})
	if errors.Is(err, gateway.ErrPending) {
		return nil // the processor will confirm by webhook
	}
	if err != nil {
		c.Audit(ctx, a, inv.ClientID, "Automatic charge of invoice %s failed: %v", inv.Ref(), err)
		return c.tx(ctx, func(tx db.Tx) error {
			return c.email(ctx, tx, EmailArgs{Template: "payment_failed", ClientID: inv.ClientID, Refs: refs("invoice", inv.ID)})
		})
	}
	ev.Kind = gateway.Payment
	ev.InvoiceID = inv.ID
	return c.applyEvents(ctx, pm.Gateway, []gateway.Event{ev})
}
