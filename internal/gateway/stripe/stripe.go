// Package stripe collects card payments through Stripe.
//
// The client pays on a Stripe-hosted Checkout page; card data never reaches
// this system. Payments and refunds are recorded only from webhook events
// whose signature verifies against the endpoint's signing secret, or from
// API responses to calls this system made itself.
//
// When card saving is enabled, a stored payment method is the string
// "cus_…|pm_…": the Stripe customer and payment method IDs joined by a
// vertical bar. Capture charges it off-session.
//
// Stripe expresses amounts in the currency's minor unit, which for the
// zero-decimal currencies (JPY, KRW, …) is the unit itself, exactly as
// money.Amount does. ISK and UGX are exceptions at Stripe (they are passed
// in a two-decimal form) and are refused rather than risk a charge off by a
// factor of a hundred.
package stripe

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	api "github.com/stripe/stripe-go/v87"
	"github.com/stripe/stripe-go/v87/webhook"

	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
)

// Metadata keys set on every object this gateway creates.
const (
	metaInvoice = "invoice_id"
	metaClient  = "client_id"
)

// Gateway implements gateway.Gateway, WebhookHandler, Capturer and
// Refunder. Create it with New; it is safe for concurrent use.
type Gateway struct {
	backends *api.Backends
}

// New returns the Stripe gateway talking to the live Stripe API (test or
// live mode is selected by the secret key).
func New() *Gateway {
	return &Gateway{backends: api.NewBackendsWithConfig(&api.BackendConfig{
		LeveledLogger: quiet,
	})}
}

// quiet keeps the library from writing to the process's standard streams;
// failures are returned as errors instead.
var quiet = &api.LeveledLogger{Level: api.LevelNull}

// newWithURL returns a gateway whose API calls go to url (tests).
func newWithURL(url string, hc *http.Client) *Gateway {
	return &Gateway{backends: api.NewBackendsWithConfig(&api.BackendConfig{
		URL:               api.String(url),
		HTTPClient:        hc,
		LeveledLogger:     quiet,
		MaxNetworkRetries: api.Int64(0),
	})}
}

// Name implements gateway.Gateway.
func (*Gateway) Name() string { return "stripe" }

// Label implements gateway.Gateway.
func (*Gateway) Label() string { return "Credit Card (Stripe)" }

// Fields implements gateway.Gateway.
func (*Gateway) Fields() []plugin.Field {
	return []plugin.Field{
		{Key: "secret_key", Label: "Secret key", Kind: plugin.Password, Required: true,
			Description: "sk_live_… or sk_test_…, or a restricted key with Checkout, Customers, PaymentIntents and Refunds access."},
		{Key: "publishable_key", Label: "Publishable key", Kind: plugin.Text,
			Description: "pk_live_… or pk_test_…; only needed by client-side integrations."},
		{Key: "webhook_secret", Label: "Webhook signing secret", Kind: plugin.Password, Required: true,
			Description: "whsec_… from the webhook endpoint. Subscribe it to checkout.session.completed, checkout.session.async_payment_succeeded, payment_intent.succeeded, charge.refunded, refund.created and refund.updated."},
		{Key: "save_cards", Label: "Save cards for automatic renewal", Kind: plugin.Bool},
	}
}

func (g *Gateway) client(cfg plugin.Config) (*api.Client, error) {
	key := cfg["secret_key"]
	if key == "" {
		return nil, errors.New("stripe: secret key not configured")
	}
	return api.NewClient(key, api.WithBackends(g.backends)), nil
}

// Checkout implements gateway.Gateway by creating a Checkout Session for
// the invoice balance and redirecting the client to it.
func (g *Gateway) Checkout(ctx context.Context, cfg plugin.Config, inv gateway.Invoice) (gateway.Checkout, error) {
	if err := check(inv); err != nil {
		return gateway.Checkout{}, err
	}
	if inv.ReturnURL == "" || inv.CancelURL == "" {
		return gateway.Checkout{}, fmt.Errorf("%w: stripe needs return and cancel URLs", gateway.ErrInvalid)
	}
	sc, err := g.client(cfg)
	if err != nil {
		return gateway.Checkout{}, err
	}
	id := strconv.FormatInt(inv.ID, 10)
	meta := map[string]string{metaInvoice: id, metaClient: strconv.FormatInt(inv.ClientID, 10)}
	name := "Invoice #" + inv.Number
	if inv.Number == "" {
		name = "Invoice #" + id
	}
	product := &api.CheckoutSessionCreateLineItemPriceDataProductDataParams{Name: api.String(name)}
	if inv.Description != "" {
		product.Description = api.String(inv.Description)
	}
	p := &api.CheckoutSessionCreateParams{
		Mode:              api.String("payment"),
		ClientReferenceID: api.String(id),
		SuccessURL:        api.String(inv.ReturnURL),
		CancelURL:         api.String(inv.CancelURL),
		Metadata:          meta,
		LineItems: []*api.CheckoutSessionCreateLineItemParams{{
			Quantity: api.Int64(1),
			PriceData: &api.CheckoutSessionCreateLineItemPriceDataParams{
				Currency:    api.String(strings.ToLower(inv.Currency)),
				UnitAmount:  api.Int64(int64(inv.Balance)),
				ProductData: product,
			},
		}},
		// The PaymentIntent carries the invoice too, so that its own events
		// and later refunds can be traced back without the session.
		PaymentIntentData: &api.CheckoutSessionCreatePaymentIntentDataParams{
			Description: api.String(name),
			Metadata:    meta,
		},
	}
	if cfg.Bool("save_cards") && inv.ClientID > 0 {
		cus, err := findCustomer(ctx, sc, inv)
		if err != nil {
			return gateway.Checkout{}, err
		}
		p.Customer = api.String(cus)
		p.PaymentIntentData.SetupFutureUsage = api.String("off_session")
	} else if inv.ClientEmail != "" {
		p.CustomerEmail = api.String(inv.ClientEmail)
	}
	s, err := sc.V1CheckoutSessions.Create(ctx, p)
	if err != nil {
		return gateway.Checkout{}, fmt.Errorf("stripe: creating checkout session: %w", err)
	}
	if !strings.HasPrefix(s.URL, "https://") {
		return gateway.Checkout{}, fmt.Errorf("%w: stripe returned no checkout URL", gateway.ErrInvalid)
	}
	return gateway.Checkout{RedirectURL: s.URL}, nil
}

// findCustomer returns the Stripe customer that represents inv's client,
// creating it if needed. Customers are matched by email and then by the
// client_id metadata this gateway sets, using the strongly consistent list
// endpoint rather than search (which lags and is not offered everywhere).
func findCustomer(ctx context.Context, sc *api.Client, inv gateway.Invoice) (string, error) {
	client := strconv.FormatInt(inv.ClientID, 10)
	if inv.ClientEmail != "" {
		list := sc.V1Customers.List(ctx, &api.CustomerListParams{
			ListParams: api.ListParams{Limit: api.Int64(100)},
			Email:      api.String(inv.ClientEmail),
		})
		n := 0
		for c, err := range list.All(ctx) {
			if err != nil {
				return "", fmt.Errorf("stripe: listing customers: %w", err)
			}
			if c.Metadata[metaClient] == client {
				return c.ID, nil
			}
			if n++; n >= 100 {
				break
			}
		}
	}
	p := &api.CustomerCreateParams{Metadata: map[string]string{metaClient: client}}
	if inv.ClientEmail != "" {
		p.Email = api.String(inv.ClientEmail)
	}
	if inv.ClientName != "" {
		p.Name = api.String(inv.ClientName)
	}
	c, err := sc.V1Customers.Create(ctx, p)
	if err != nil {
		return "", fmt.Errorf("stripe: creating customer: %w", err)
	}
	return c.ID, nil
}

// Webhook implements gateway.WebhookHandler.
//
// The Stripe-Signature header is verified, including its timestamp, before
// anything in the body is believed. Events this system did not cause (no
// invoice_id metadata), unpaid sessions and unknown event types yield no
// events and no error, so Stripe stops retrying them.
func (g *Gateway) Webhook(ctx context.Context, cfg plugin.Config, r *http.Request) ([]gateway.Event, error) {
	secret := cfg["webhook_secret"]
	if secret == "" {
		return nil, errors.New("stripe: webhook secret not configured")
	}
	body, err := gateway.ReadBody(r)
	if err != nil {
		return nil, err
	}
	// The API version check is relaxed because the handful of fields read
	// below (amounts, currencies, IDs, statuses, metadata) are the same on
	// every API version; the signature and its age are still enforced.
	ev, err := webhook.ConstructEventWithOptions(body, r.Header.Get("Stripe-Signature"), secret,
		webhook.ConstructEventOptions{IgnoreAPIVersionMismatch: true})
	if err != nil {
		return nil, fmt.Errorf("%w: stripe webhook: %w", gateway.ErrInvalid, err)
	}
	if ev.Data == nil || len(ev.Data.Raw) == 0 {
		return nil, fmt.Errorf("%w: stripe event %s has no object", gateway.ErrInvalid, ev.ID)
	}
	switch ev.Type {
	case "checkout.session.completed", "checkout.session.async_payment_succeeded":
		var s api.CheckoutSession
		if err := decode(ev, &s); err != nil {
			return nil, err
		}
		return g.sessionPaid(ctx, cfg, &s)
	case "payment_intent.succeeded":
		var pi api.PaymentIntent
		if err := decode(ev, &pi); err != nil {
			return nil, err
		}
		if _, ok := invoiceOf(pi.Metadata); !ok {
			return nil, nil
		}
		e, err := intentEvent(&pi, 0)
		if err != nil {
			return nil, err
		}
		return []gateway.Event{e}, nil
	case "charge.refunded":
		var ch api.Charge
		if err := decode(ev, &ch); err != nil {
			return nil, err
		}
		return g.chargeRefunded(ctx, cfg, &ch)
	case "refund.created", "refund.updated":
		var rf api.Refund
		if err := decode(ev, &rf); err != nil {
			return nil, err
		}
		if rf.Status != api.RefundStatusSucceeded || rf.PaymentIntent == nil {
			return nil, nil
		}
		sc, err := g.client(cfg)
		if err != nil {
			return nil, err
		}
		pi, err := sc.V1PaymentIntents.Retrieve(ctx, rf.PaymentIntent.ID, nil)
		if err != nil {
			return nil, fmt.Errorf("stripe: retrieving payment intent: %w", err)
		}
		if _, ok := invoiceOf(pi.Metadata); !ok {
			return nil, nil
		}
		e, err := refundEvent(&rf, pi)
		if err != nil {
			return nil, err
		}
		return []gateway.Event{e}, nil
	}
	return nil, nil
}

// decode unmarshals the object an event carries.
func decode(ev api.Event, v any) error {
	if err := json.Unmarshal(ev.Data.Raw, v); err != nil {
		return fmt.Errorf("%w: stripe %s object: %w", gateway.ErrInvalid, ev.Type, err)
	}
	return nil
}

// sessionPaid turns a completed Checkout Session into a payment event.
func (g *Gateway) sessionPaid(ctx context.Context, cfg plugin.Config, s *api.CheckoutSession) ([]gateway.Event, error) {
	inv, ok := invoiceOf(s.Metadata)
	if !ok || s.Mode != api.CheckoutSessionModePayment {
		return nil, nil // not a session this system created
	}
	if s.PaymentStatus != api.CheckoutSessionPaymentStatusPaid {
		return nil, nil // async methods report success in a later event
	}
	if s.ClientReferenceID != strconv.FormatInt(inv, 10) {
		return nil, fmt.Errorf("%w: stripe session %s: reference %q is not invoice %d",
			gateway.ErrMismatch, s.ID, s.ClientReferenceID, inv)
	}
	if s.PaymentIntent == nil || s.PaymentIntent.ID == "" {
		return nil, fmt.Errorf("%w: stripe session %s has no payment intent", gateway.ErrInvalid, s.ID)
	}
	amt, cur, err := fromStripe(s.AmountTotal, string(s.Currency))
	if err != nil {
		return nil, err
	}
	if amt <= 0 {
		return nil, fmt.Errorf("%w: stripe session %s paid %d", gateway.ErrInvalid, s.ID, amt)
	}
	e := gateway.Event{
		Kind:      gateway.Payment,
		InvoiceID: inv,
		Ref:       s.PaymentIntent.ID,
		Amount:    amt,
		Currency:  cur,
	}
	if cfg.Bool("save_cards") && s.Customer != nil && validID(s.Customer.ID, "cus_") {
		pm, err := g.storedMethod(ctx, cfg, &e, s.Customer.ID)
		if err != nil {
			return nil, err
		}
		e.PayMethod = pm
	}
	return []gateway.Event{e}, nil
}

// storedMethod fetches the PaymentIntent behind a paid session to learn the
// card that was saved, confirming on the way that it agrees with e.
func (g *Gateway) storedMethod(ctx context.Context, cfg plugin.Config, e *gateway.Event, customer string) (*gateway.PayMethod, error) {
	sc, err := g.client(cfg)
	if err != nil {
		return nil, err
	}
	p := &api.PaymentIntentRetrieveParams{}
	p.AddExpand("payment_method")
	pi, err := sc.V1PaymentIntents.Retrieve(ctx, e.Ref, p)
	if err != nil {
		return nil, fmt.Errorf("stripe: retrieving payment intent: %w", err)
	}
	got, err := intentEvent(pi, e.InvoiceID)
	if err != nil {
		return nil, err
	}
	if got.Amount != e.Amount || got.Currency != e.Currency {
		return nil, fmt.Errorf("%w: stripe payment intent %s disagrees with its session", gateway.ErrMismatch, pi.ID)
	}
	if pi.Customer == nil || pi.Customer.ID != customer {
		return nil, fmt.Errorf("%w: stripe payment intent %s is not for customer %s", gateway.ErrMismatch, pi.ID, customer)
	}
	if pi.PaymentMethod == nil || !validID(pi.PaymentMethod.ID, "pm_") {
		return nil, nil
	}
	pm := &gateway.PayMethod{Token: customer + "|" + pi.PaymentMethod.ID, Label: "Card"}
	if c := pi.PaymentMethod.Card; c != nil {
		brand := c.DisplayBrand
		if brand == "" {
			brand = string(c.Brand)
		}
		pm.Label = strings.TrimSpace(titleCase(brand) + " •••• " + c.Last4)
		if c.ExpMonth > 0 && c.ExpYear > 0 {
			pm.Expires = fmt.Sprintf("%02d/%02d", c.ExpMonth, c.ExpYear%100)
		}
	}
	return pm, nil
}

// chargeRefunded reports every settled refund of a charge. The list is
// fetched from the API: recent API versions no longer embed it in the
// charge, and the API is authoritative anyway.
func (g *Gateway) chargeRefunded(ctx context.Context, cfg plugin.Config, ch *api.Charge) ([]gateway.Event, error) {
	if ch.PaymentIntent == nil || ch.PaymentIntent.ID == "" {
		return nil, nil
	}
	sc, err := g.client(cfg)
	if err != nil {
		return nil, err
	}
	pi, err := sc.V1PaymentIntents.Retrieve(ctx, ch.PaymentIntent.ID, nil)
	if err != nil {
		return nil, fmt.Errorf("stripe: retrieving payment intent: %w", err)
	}
	if _, ok := invoiceOf(pi.Metadata); !ok {
		return nil, nil
	}
	var out []gateway.Event
	list := sc.V1Refunds.List(ctx, &api.RefundListParams{
		ListParams: api.ListParams{Limit: api.Int64(100)},
		Charge:     api.String(ch.ID),
	})
	for rf, err := range list.All(ctx) {
		if err != nil {
			return nil, fmt.Errorf("stripe: listing refunds: %w", err)
		}
		if rf.Status != api.RefundStatusSucceeded {
			continue
		}
		e, err := refundEvent(rf, pi)
		if err != nil {
			return nil, err
		}
		out = append(out, e)
	}
	return out, nil
}

// Capture implements gateway.Capturer: it charges a stored card off-session
// for the invoice balance. A payment that needs the client (authentication)
// or is still processing is an error; a processing payment that later
// succeeds arrives as a payment_intent.succeeded webhook.
func (g *Gateway) Capture(ctx context.Context, cfg plugin.Config, inv gateway.Invoice, pm gateway.PayMethod) (gateway.Event, error) {
	if err := check(inv); err != nil {
		return gateway.Event{}, err
	}
	cus, method, err := parseToken(pm.Token)
	if err != nil {
		return gateway.Event{}, err
	}
	sc, err := g.client(cfg)
	if err != nil {
		return gateway.Event{}, err
	}
	id := strconv.FormatInt(inv.ID, 10)
	desc := "Invoice #" + inv.Number
	if inv.Number == "" {
		desc = "Invoice #" + id
	}
	pi, err := sc.V1PaymentIntents.Create(ctx, &api.PaymentIntentCreateParams{
		Amount:        api.Int64(int64(inv.Balance)),
		Currency:      api.String(strings.ToLower(inv.Currency)),
		Customer:      api.String(cus),
		PaymentMethod: api.String(method),
		Confirm:       api.Bool(true),
		OffSession:    api.Bool(true),
		Description:   api.String(desc),
		Metadata:      map[string]string{metaInvoice: id, metaClient: strconv.FormatInt(inv.ClientID, 10)},
	})
	if err != nil {
		return gateway.Event{}, fmt.Errorf("stripe: charging stored card: %w", err)
	}
	switch pi.Status {
	case api.PaymentIntentStatusSucceeded:
	case api.PaymentIntentStatusProcessing:
		return gateway.Event{}, fmt.Errorf("stripe: payment intent %s: %w", pi.ID, gateway.ErrPending)
	default:
		return gateway.Event{}, fmt.Errorf("stripe: payment intent %s ended %s", pi.ID, pi.Status)
	}
	e, err := intentEvent(pi, inv.ID)
	if err != nil {
		return gateway.Event{}, err
	}
	if e.Amount != inv.Balance || !gateway.SameCurrency(e.Currency, inv.Currency) {
		return gateway.Event{}, fmt.Errorf("%w: stripe charged %s %s for invoice %d, asked %s %s", gateway.ErrMismatch,
			e.Amount.Format(inv.Decimals), e.Currency, inv.ID, inv.Balance.Format(inv.Decimals), strings.ToUpper(inv.Currency))
	}
	return e, nil
}

// Refund implements gateway.Refunder. ref is the PaymentIntent ID recorded
// with the payment. A refund Stripe has not settled yet returns
// gateway.ErrPending; the refund.updated webhook reports it once it has.
func (g *Gateway) Refund(ctx context.Context, cfg plugin.Config, ref string, amount money.Amount, currency string) (gateway.Event, error) {
	if !validID(ref, "pi_") {
		return gateway.Event{}, fmt.Errorf("%w: %q is not a stripe payment intent", gateway.ErrInvalid, ref)
	}
	if amount <= 0 || !gateway.ValidCurrency(currency) {
		return gateway.Event{}, fmt.Errorf("%w: refund of %d %q", gateway.ErrInvalid, amount, currency)
	}
	sc, err := g.client(cfg)
	if err != nil {
		return gateway.Event{}, err
	}
	pi, err := sc.V1PaymentIntents.Retrieve(ctx, ref, nil)
	if err != nil {
		return gateway.Event{}, fmt.Errorf("stripe: retrieving payment intent: %w", err)
	}
	if !gateway.SameCurrency(string(pi.Currency), currency) {
		return gateway.Event{}, fmt.Errorf("%w: payment %s is in %s, not %s", gateway.ErrMismatch,
			ref, strings.ToUpper(string(pi.Currency)), strings.ToUpper(currency))
	}
	if _, _, err := fromStripe(int64(amount), currency); err != nil {
		return gateway.Event{}, err
	}
	p := &api.RefundCreateParams{
		PaymentIntent: api.String(ref),
		Amount:        api.Int64(int64(amount)),
	}
	if inv, ok := invoiceOf(pi.Metadata); ok {
		p.Metadata = map[string]string{metaInvoice: strconv.FormatInt(inv, 10)}
	}
	rf, err := sc.V1Refunds.Create(ctx, p)
	if err != nil {
		return gateway.Event{}, fmt.Errorf("stripe: creating refund: %w", err)
	}
	switch rf.Status {
	case api.RefundStatusSucceeded:
	case api.RefundStatusPending, api.RefundStatusRequiresAction:
		return gateway.Event{}, fmt.Errorf("stripe: refund %s: %w", rf.ID, gateway.ErrPending)
	default:
		return gateway.Event{}, fmt.Errorf("stripe: refund %s ended %s", rf.ID, rf.Status)
	}
	e, err := refundEvent(rf, pi)
	if err != nil {
		return gateway.Event{}, err
	}
	if e.Amount != amount {
		return gateway.Event{}, fmt.Errorf("%w: stripe refunded %d, asked %d", gateway.ErrMismatch, e.Amount, amount)
	}
	return e, nil
}

// intentEvent converts a succeeded PaymentIntent into a payment event. If
// want is non-zero the intent must belong to that invoice.
func intentEvent(pi *api.PaymentIntent, want int64) (gateway.Event, error) {
	inv, ok := invoiceOf(pi.Metadata)
	if !ok {
		return gateway.Event{}, fmt.Errorf("%w: stripe payment intent %s has no invoice", gateway.ErrMismatch, pi.ID)
	}
	if want != 0 && inv != want {
		return gateway.Event{}, fmt.Errorf("%w: stripe payment intent %s is for invoice %d, not %d",
			gateway.ErrMismatch, pi.ID, inv, want)
	}
	if pi.Status != api.PaymentIntentStatusSucceeded {
		return gateway.Event{}, fmt.Errorf("stripe: payment intent %s is %s: %w", pi.ID, pi.Status, gateway.ErrPending)
	}
	amt, cur, err := fromStripe(pi.AmountReceived, string(pi.Currency))
	if err != nil {
		return gateway.Event{}, err
	}
	if amt <= 0 {
		return gateway.Event{}, fmt.Errorf("%w: stripe payment intent %s received %d", gateway.ErrInvalid, pi.ID, amt)
	}
	return gateway.Event{Kind: gateway.Payment, InvoiceID: inv, Ref: pi.ID, Amount: amt, Currency: cur}, nil
}

// refundEvent converts a succeeded refund of pi into a refund event.
func refundEvent(rf *api.Refund, pi *api.PaymentIntent) (gateway.Event, error) {
	inv, ok := invoiceOf(pi.Metadata)
	if !ok {
		return gateway.Event{}, fmt.Errorf("%w: stripe payment intent %s has no invoice", gateway.ErrMismatch, pi.ID)
	}
	if rf.PaymentIntent != nil && rf.PaymentIntent.ID != "" && rf.PaymentIntent.ID != pi.ID {
		return gateway.Event{}, fmt.Errorf("%w: stripe refund %s is not of %s", gateway.ErrMismatch, rf.ID, pi.ID)
	}
	if !gateway.SameCurrency(string(rf.Currency), string(pi.Currency)) {
		return gateway.Event{}, fmt.Errorf("%w: stripe refund %s currency %s differs from payment's %s",
			gateway.ErrMismatch, rf.ID, rf.Currency, pi.Currency)
	}
	amt, cur, err := fromStripe(rf.Amount, string(rf.Currency))
	if err != nil {
		return gateway.Event{}, err
	}
	if amt <= 0 || rf.ID == "" {
		return gateway.Event{}, fmt.Errorf("%w: stripe refund %q of %d", gateway.ErrInvalid, rf.ID, amt)
	}
	return gateway.Event{Kind: gateway.Refund, InvoiceID: inv, Ref: rf.ID, ParentRef: pi.ID, Amount: amt, Currency: cur}, nil
}

// invoiceOf reads the invoice ID this gateway stores in metadata.
func invoiceOf(meta map[string]string) (int64, bool) {
	n, err := strconv.ParseInt(meta[metaInvoice], 10, 64)
	return n, err == nil && n > 0
}

// special lists currencies Stripe represents in a form other than their
// ISO 4217 minor unit.
var special = map[string]bool{"ISK": true, "UGX": true}

// check validates an invoice for collection through Stripe.
func check(inv gateway.Invoice) error {
	if err := inv.Check(); err != nil {
		return err
	}
	if special[strings.ToUpper(inv.Currency)] {
		return fmt.Errorf("%w: stripe amounts in %s are not supported", gateway.ErrInvalid, strings.ToUpper(inv.Currency))
	}
	return nil
}

// fromStripe converts a Stripe amount and currency into the system's.
func fromStripe(amount int64, currency string) (money.Amount, string, error) {
	cur := strings.ToUpper(currency)
	if !gateway.ValidCurrency(cur) || special[cur] {
		return 0, "", fmt.Errorf("%w: stripe currency %q", gateway.ErrInvalid, currency)
	}
	return money.Amount(amount), cur, nil
}

// parseToken splits a stored payment method token "cus_…|pm_…".
func parseToken(tok string) (customer, method string, err error) {
	customer, method, ok := strings.Cut(tok, "|")
	if !ok || !validID(customer, "cus_") || !validID(method, "pm_") {
		return "", "", fmt.Errorf("%w: malformed stripe payment method token", gateway.ErrInvalid)
	}
	return customer, method, nil
}

// validID reports whether s is a Stripe object ID with the given prefix.
func validID(s, prefix string) bool {
	rest, ok := strings.CutPrefix(s, prefix)
	if !ok || rest == "" || len(s) > 255 {
		return false
	}
	for i := 0; i < len(rest); i++ {
		c := rest[i]
		switch {
		case 'a' <= c && c <= 'z', 'A' <= c && c <= 'Z', '0' <= c && c <= '9', c == '_':
		default:
			return false
		}
	}
	return true
}

// titleCase upper-cases the first letter of an ASCII card brand ("visa").
func titleCase(s string) string {
	if s == "" || s[0] < 'a' || s[0] > 'z' {
		return s
	}
	return string(s[0]-'a'+'A') + s[1:]
}
