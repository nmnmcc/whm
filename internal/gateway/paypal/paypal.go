// Package paypal collects payments through PayPal Checkout using the REST
// Orders v2 API, spoken directly over net/http.
//
// The flow: Checkout creates an order for the invoice balance and sends the
// client to PayPal to approve it; Return checks the approved order against
// the invoice and only then captures it; webhooks, authenticated by PayPal's
// verify-webhook-signature API, report captures that complete later and
// refunds. The invoice ID travels as the order's custom_id and is checked on
// every path back.
package paypal

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"

	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
)

// API hosts.
const (
	liveURL    = "https://api-m.paypal.com"
	sandboxURL = "https://api-m.sandbox.paypal.com"
)

// Gateway implements gateway.Gateway, ReturnHandler, WebhookHandler and
// Refunder. Create it with New; it is safe for concurrent use.
type Gateway struct {
	baseURL string // overrides the live/sandbox host (tests)
	hc      *http.Client
	now     func() time.Time

	mu     sync.Mutex
	tokens map[string]token // by credentials
}

type token struct {
	value   string
	expires time.Time
}

// New returns the PayPal gateway.
func New() *Gateway {
	return &Gateway{hc: &http.Client{Timeout: 30 * time.Second}, now: time.Now, tokens: map[string]token{}}
}

// Name implements gateway.Gateway.
func (*Gateway) Name() string { return "paypal" }

// Label implements gateway.Gateway.
func (*Gateway) Label() string { return "PayPal" }

// Fields implements gateway.Gateway.
func (*Gateway) Fields() []plugin.Field {
	return []plugin.Field{
		{Key: "client_id", Label: "Client ID", Kind: plugin.Text, Required: true},
		{Key: "secret", Label: "Secret", Kind: plugin.Password, Required: true},
		{Key: "sandbox", Label: "Sandbox mode", Kind: plugin.Bool},
		{Key: "webhook_id", Label: "Webhook ID", Kind: plugin.Text, Required: true,
			Description: "ID of the webhook registered in the PayPal app, subscribed to PAYMENT.CAPTURE.COMPLETED and PAYMENT.CAPTURE.REFUNDED."},
	}
}

func (g *Gateway) base(cfg plugin.Config) string {
	switch {
	case g.baseURL != "":
		return g.baseURL
	case cfg.Bool("sandbox"):
		return sandboxURL
	}
	return liveURL
}

// Wire types: only the fields this package reads or writes.

type amount struct {
	Currency string `json:"currency_code"`
	Value    string `json:"value"`
}

type link struct {
	Href string `json:"href"`
	Rel  string `json:"rel"`
}

type capture struct {
	ID        string  `json:"id"`
	Status    string  `json:"status"`
	Amount    *amount `json:"amount"`
	CustomID  string  `json:"custom_id"`
	Breakdown *struct {
		Fee *amount `json:"paypal_fee"`
	} `json:"seller_receivable_breakdown"`
	Links []link `json:"links"`
}

type refund struct {
	ID       string  `json:"id"`
	Status   string  `json:"status"`
	Amount   *amount `json:"amount"`
	CustomID string  `json:"custom_id"`
	Links    []link  `json:"links"`
}

type order struct {
	ID            string `json:"id"`
	Status        string `json:"status"`
	PurchaseUnits []struct {
		CustomID string  `json:"custom_id"`
		Amount   *amount `json:"amount"`
		Payments *struct {
			Captures []capture `json:"captures"`
		} `json:"payments"`
	} `json:"purchase_units"`
	Links []link `json:"links"`
}

// apiError is PayPal's error body.
type apiError struct {
	Status  int    `json:"-"`
	Name    string `json:"name"`
	Message string `json:"message"`
	DebugID string `json:"debug_id"`
	Details []struct {
		Issue string `json:"issue"`
	} `json:"details"`
}

func (e *apiError) Error() string {
	s := fmt.Sprintf("paypal: HTTP %d %s", e.Status, e.Name)
	if e.Message != "" {
		s += ": " + e.Message
	}
	for _, d := range e.Details {
		s += " [" + d.Issue + "]"
	}
	if e.DebugID != "" {
		s += " (debug_id " + e.DebugID + ")"
	}
	return s
}

func (e *apiError) has(issue string) bool {
	for _, d := range e.Details {
		if d.Issue == issue {
			return true
		}
	}
	return false
}

// accessToken returns a cached OAuth2 client-credentials token, fetching a
// new one when the cached one is missing or about to expire.
func (g *Gateway) accessToken(ctx context.Context, cfg plugin.Config) (string, error) {
	id, secret := cfg["client_id"], cfg["secret"]
	if id == "" || secret == "" {
		return "", errors.New("paypal: client ID and secret not configured")
	}
	key := g.cacheKey(cfg)
	g.mu.Lock()
	tok, ok := g.tokens[key]
	g.mu.Unlock()
	if ok && g.now().Before(tok.expires) {
		return tok.value, nil
	}

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, g.base(cfg)+"/v1/oauth2/token",
		strings.NewReader("grant_type=client_credentials"))
	if err != nil {
		return "", fmt.Errorf("paypal: %w", err)
	}
	req.SetBasicAuth(id, secret)
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	var out struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int64  `json:"expires_in"`
	}
	if err := g.do(req, &out); err != nil {
		return "", fmt.Errorf("paypal: obtaining access token: %w", err)
	}
	if out.AccessToken == "" {
		return "", errors.New("paypal: empty access token")
	}
	// Renew a minute early so a token never expires in flight.
	life := time.Duration(out.ExpiresIn)*time.Second - time.Minute
	tok = token{value: out.AccessToken, expires: g.now().Add(life)}
	g.mu.Lock()
	g.tokens[key] = tok
	g.mu.Unlock()
	return tok.value, nil
}

// forget drops the cached token for cfg's credentials.
func (g *Gateway) forget(cfg plugin.Config) {
	g.mu.Lock()
	delete(g.tokens, g.cacheKey(cfg))
	g.mu.Unlock()
}

// cacheKey identifies a set of credentials without keeping the secret in
// memory longer than the configuration that holds it.
func (g *Gateway) cacheKey(cfg plugin.Config) string {
	sum := sha256.Sum256([]byte(g.base(cfg) + "\x00" + cfg["client_id"] + "\x00" + cfg["secret"]))
	return hex.EncodeToString(sum[:])
}

// rawJSON is a request body that is already encoded.
type rawJSON []byte

// call performs an authenticated JSON request. A rejected token is renewed
// and the request retried once; requestID, if set, makes a POST idempotent
// at PayPal.
func (g *Gateway) call(ctx context.Context, cfg plugin.Config, method, path, requestID string, in, out any) error {
	var body []byte
	switch in := in.(type) {
	case nil:
	case rawJSON:
		body = in
	default:
		var err error
		if body, err = json.Marshal(in); err != nil {
			return fmt.Errorf("paypal: %w", err)
		}
	}
	for attempt := 0; ; attempt++ {
		tok, err := g.accessToken(ctx, cfg)
		if err != nil {
			return err
		}
		req, err := http.NewRequestWithContext(ctx, method, g.base(cfg)+path, bytes.NewReader(body))
		if err != nil {
			return fmt.Errorf("paypal: %w", err)
		}
		req.Header.Set("Authorization", "Bearer "+tok)
		req.Header.Set("Accept", "application/json")
		if in != nil {
			req.Header.Set("Content-Type", "application/json")
		}
		req.Header.Set("Prefer", "return=representation")
		if requestID != "" {
			req.Header.Set("PayPal-Request-Id", requestID)
		}
		err = g.do(req, out)
		var ae *apiError
		if attempt == 0 && errors.As(err, &ae) && ae.Status == http.StatusUnauthorized {
			g.forget(cfg)
			continue
		}
		return err
	}
}

// do sends req and decodes a JSON response into out.
func (g *Gateway) do(req *http.Request, out any) error {
	resp, err := g.hc.Do(req)
	if err != nil {
		return err
	}
	defer resp.Body.Close()
	b, err := io.ReadAll(io.LimitReader(resp.Body, gateway.MaxBody))
	if err != nil {
		return err
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		ae := &apiError{Status: resp.StatusCode}
		_ = json.Unmarshal(b, ae) // best effort: the status alone is an error
		return ae
	}
	if out == nil || len(b) == 0 {
		return nil
	}
	if err := json.Unmarshal(b, out); err != nil {
		return fmt.Errorf("%w: paypal response: %w", gateway.ErrInvalid, err)
	}
	return nil
}

// Checkout implements gateway.Gateway: it creates an order for the invoice
// balance and redirects the client to PayPal to approve it.
func (g *Gateway) Checkout(ctx context.Context, cfg plugin.Config, inv gateway.Invoice) (gateway.Checkout, error) {
	if err := inv.Check(); err != nil {
		return gateway.Checkout{}, err
	}
	if inv.ReturnURL == "" || inv.CancelURL == "" {
		return gateway.Checkout{}, fmt.Errorf("%w: paypal needs return and cancel URLs", gateway.ErrInvalid)
	}
	value, err := format(inv.Balance, inv.Currency, inv.Decimals)
	if err != nil {
		return gateway.Checkout{}, err
	}
	unit := map[string]any{
		"custom_id": strconv.FormatInt(inv.ID, 10),
		"amount":    amount{Currency: strings.ToUpper(inv.Currency), Value: value},
	}
	if inv.Number != "" {
		unit["invoice_id"] = clip(inv.Number, 127)
		unit["description"] = clip("Invoice #"+inv.Number, 127)
	}
	req := map[string]any{
		"intent":         "CAPTURE",
		"purchase_units": []any{unit},
		"payment_source": map[string]any{"paypal": map[string]any{"experience_context": map[string]any{
			"return_url":          inv.ReturnURL,
			"cancel_url":          inv.CancelURL,
			"user_action":         "PAY_NOW",
			"shipping_preference": "NO_SHIPPING",
		}}},
	}
	var o order
	if err := g.call(ctx, cfg, http.MethodPost, "/v2/checkout/orders", newRequestID(), req, &o); err != nil {
		return gateway.Checkout{}, fmt.Errorf("paypal: creating order: %w", err)
	}
	for _, l := range o.Links {
		if (l.Rel == "payer-action" || l.Rel == "approve") && strings.HasPrefix(l.Href, "https://") {
			return gateway.Checkout{RedirectURL: l.Href}, nil
		}
	}
	return gateway.Checkout{}, fmt.Errorf("%w: paypal order %s has no approval link", gateway.ErrInvalid, o.ID)
}

// Return implements gateway.ReturnHandler. The order named by the token
// query parameter must belong to inv and ask for exactly its balance in its
// currency before it is captured. An order captured already (a reloaded
// return page) reports its capture again, which the core records once.
func (g *Gateway) Return(ctx context.Context, cfg plugin.Config, inv gateway.Invoice, r *http.Request) ([]gateway.Event, error) {
	id := r.URL.Query().Get("token")
	if !validID(id) {
		return nil, fmt.Errorf("%w: paypal order token %q", gateway.ErrInvalid, id)
	}
	var o order
	if err := g.call(ctx, cfg, http.MethodGet, "/v2/checkout/orders/"+url.PathEscape(id), "", nil, &o); err != nil {
		return nil, fmt.Errorf("paypal: fetching order: %w", err)
	}
	if len(o.PurchaseUnits) != 1 {
		return nil, fmt.Errorf("%w: paypal order %s has %d purchase units", gateway.ErrInvalid, id, len(o.PurchaseUnits))
	}
	pu := o.PurchaseUnits[0]
	if pu.CustomID != strconv.FormatInt(inv.ID, 10) {
		return nil, fmt.Errorf("%w: paypal order %s is not for invoice %d", gateway.ErrMismatch, id, inv.ID)
	}
	switch o.Status {
	case "APPROVED":
		// Check the order against the invoice before taking the money.
		if err := inv.Check(); err != nil {
			return nil, err
		}
		if pu.Amount == nil || !gateway.SameCurrency(pu.Amount.Currency, inv.Currency) {
			return nil, fmt.Errorf("%w: paypal order %s currency", gateway.ErrMismatch, id)
		}
		want, err := parse(*pu.Amount)
		if err != nil {
			return nil, err
		}
		if want != inv.Balance {
			return nil, fmt.Errorf("%w: paypal order %s is for %s, invoice %d owes %s", gateway.ErrMismatch,
				id, pu.Amount.Value, inv.ID, inv.Balance.Format(inv.Decimals))
		}
		var c order
		err = g.call(ctx, cfg, http.MethodPost, "/v2/checkout/orders/"+url.PathEscape(id)+"/capture", newRequestID(), struct{}{}, &c)
		var ae *apiError
		switch {
		case errors.As(err, &ae) && ae.has("ORDER_ALREADY_CAPTURED"):
			if err := g.call(ctx, cfg, http.MethodGet, "/v2/checkout/orders/"+url.PathEscape(id), "", nil, &c); err != nil {
				return nil, fmt.Errorf("paypal: fetching order: %w", err)
			}
		case err != nil:
			return nil, fmt.Errorf("paypal: capturing order: %w", err)
		}
		return captured(&c, inv, want)
	case "COMPLETED":
		if pu.Amount == nil {
			return nil, fmt.Errorf("%w: paypal order %s has no amount", gateway.ErrInvalid, id)
		}
		want, err := parse(*pu.Amount)
		if err != nil {
			return nil, err
		}
		return captured(&o, inv, want)
	}
	return nil, fmt.Errorf("paypal: order %s is %s, not approved", id, o.Status)
}

// captured extracts the payment from a captured order, which must be for
// inv and have taken exactly want.
func captured(o *order, inv gateway.Invoice, want money.Amount) ([]gateway.Event, error) {
	if o.Status != "COMPLETED" || len(o.PurchaseUnits) != 1 || o.PurchaseUnits[0].Payments == nil ||
		len(o.PurchaseUnits[0].Payments.Captures) != 1 {
		return nil, fmt.Errorf("paypal: order %s is %s without a single capture: %w", o.ID, o.Status, gateway.ErrPending)
	}
	c := o.PurchaseUnits[0].Payments.Captures[0]
	if c.CustomID != "" && c.CustomID != strconv.FormatInt(inv.ID, 10) {
		return nil, fmt.Errorf("%w: paypal capture %s is not for invoice %d", gateway.ErrMismatch, c.ID, inv.ID)
	}
	e, err := captureEvent(&c, inv.ID)
	if err != nil {
		return nil, err
	}
	if e.Amount != want || !gateway.SameCurrency(e.Currency, inv.Currency) {
		return nil, fmt.Errorf("%w: paypal captured %s %s, expected %s %s", gateway.ErrMismatch,
			c.Amount.Value, e.Currency, want.Format(gateway.Decimals(inv.Currency)), strings.ToUpper(inv.Currency))
	}
	return []gateway.Event{e}, nil
}

// captureEvent converts a completed capture into a payment event.
func captureEvent(c *capture, inv int64) (gateway.Event, error) {
	switch {
	case c.Status == "PENDING":
		return gateway.Event{}, fmt.Errorf("paypal: capture %s: %w", c.ID, gateway.ErrPending)
	case c.Status != "COMPLETED":
		return gateway.Event{}, fmt.Errorf("paypal: capture %s is %s", c.ID, c.Status)
	case !validID(c.ID) || c.Amount == nil:
		return gateway.Event{}, fmt.Errorf("%w: paypal capture %q", gateway.ErrInvalid, c.ID)
	}
	amt, err := parse(*c.Amount)
	if err != nil {
		return gateway.Event{}, err
	}
	if amt <= 0 {
		return gateway.Event{}, fmt.Errorf("%w: paypal capture %s of %s", gateway.ErrInvalid, c.ID, c.Amount.Value)
	}
	e := gateway.Event{Kind: gateway.Payment, InvoiceID: inv, Ref: c.ID, Amount: amt, Currency: strings.ToUpper(c.Amount.Currency)}
	if c.Breakdown != nil && c.Breakdown.Fee != nil && gateway.SameCurrency(c.Breakdown.Fee.Currency, e.Currency) {
		if fee, err := parse(*c.Breakdown.Fee); err == nil && fee >= 0 && fee <= amt {
			e.Fee = fee
		}
	}
	return e, nil
}

// Webhook implements gateway.WebhookHandler. The notification is passed
// back to PayPal's verify-webhook-signature API with the transmission
// headers and the configured webhook ID; only a SUCCESS verdict lets its
// content through.
func (g *Gateway) Webhook(ctx context.Context, cfg plugin.Config, r *http.Request) ([]gateway.Event, error) {
	webhookID := cfg["webhook_id"]
	if webhookID == "" {
		return nil, errors.New("paypal: webhook ID not configured")
	}
	body, err := gateway.ReadBody(r)
	if err != nil {
		return nil, err
	}
	if !json.Valid(body) {
		return nil, fmt.Errorf("%w: paypal webhook body is not JSON", gateway.ErrInvalid)
	}
	verify := map[string]string{"webhook_id": webhookID}
	for _, h := range [...]struct{ field, header string }{
		{"auth_algo", "PAYPAL-AUTH-ALGO"},
		{"cert_url", "PAYPAL-CERT-URL"},
		{"transmission_id", "PAYPAL-TRANSMISSION-ID"},
		{"transmission_sig", "PAYPAL-TRANSMISSION-SIG"},
		{"transmission_time", "PAYPAL-TRANSMISSION-TIME"},
	} {
		v := r.Header.Get(h.header)
		if v == "" {
			return nil, fmt.Errorf("%w: paypal webhook lacks %s", gateway.ErrInvalid, h.header)
		}
		verify[h.field] = v
	}
	// The event must reach PayPal byte for byte as it was signed, so it is
	// spliced into the request rather than re-encoded (encoding/json would
	// compact it and escape HTML characters).
	head, err := json.Marshal(verify)
	if err != nil {
		return nil, fmt.Errorf("paypal: %w", err)
	}
	req := make(rawJSON, 0, len(head)+len(body)+20)
	req = append(req, head[:len(head)-1]...)
	req = append(req, `,"webhook_event":`...)
	req = append(req, body...)
	req = append(req, '}')
	var verdict struct {
		Status string `json:"verification_status"`
	}
	if err := g.call(ctx, cfg, http.MethodPost, "/v1/notifications/verify-webhook-signature", "", req, &verdict); err != nil {
		return nil, fmt.Errorf("paypal: verifying webhook: %w", err)
	}
	if verdict.Status != "SUCCESS" {
		return nil, fmt.Errorf("%w: paypal webhook signature: %s", gateway.ErrInvalid, verdict.Status)
	}

	var ev struct {
		ID       string          `json:"id"`
		Type     string          `json:"event_type"`
		Resource json.RawMessage `json:"resource"`
	}
	if err := json.Unmarshal(body, &ev); err != nil {
		return nil, fmt.Errorf("%w: paypal webhook: %w", gateway.ErrInvalid, err)
	}
	switch ev.Type {
	case "PAYMENT.CAPTURE.COMPLETED":
		var c capture
		if err := json.Unmarshal(ev.Resource, &c); err != nil {
			return nil, fmt.Errorf("%w: paypal capture: %w", gateway.ErrInvalid, err)
		}
		inv, ok := invoiceOf(c.CustomID)
		if !ok {
			return nil, nil // not a payment this system asked for
		}
		e, err := captureEvent(&c, inv)
		if err != nil {
			return nil, err
		}
		return []gateway.Event{e}, nil
	case "PAYMENT.CAPTURE.REFUNDED":
		var rf refund
		if err := json.Unmarshal(ev.Resource, &rf); err != nil {
			return nil, fmt.Errorf("%w: paypal refund: %w", gateway.ErrInvalid, err)
		}
		parent := up(rf.Links)
		if parent == "" {
			return nil, fmt.Errorf("%w: paypal refund %s names no capture", gateway.ErrInvalid, rf.ID)
		}
		// The capture, fetched from the API, says which invoice was paid.
		var c capture
		if err := g.call(ctx, cfg, http.MethodGet, "/v2/payments/captures/"+url.PathEscape(parent), "", nil, &c); err != nil {
			return nil, fmt.Errorf("paypal: fetching capture: %w", err)
		}
		inv, ok := invoiceOf(c.CustomID)
		if !ok {
			return nil, nil
		}
		e, err := refundEvent(&rf, &c, inv)
		if err != nil {
			if errors.Is(err, gateway.ErrPending) {
				return nil, nil // reported again when it completes
			}
			return nil, err
		}
		return []gateway.Event{e}, nil
	}
	return nil, nil
}

// Refund implements gateway.Refunder. ref is the capture ID recorded with
// the payment. A refund PayPal has not completed returns gateway.ErrPending;
// PAYMENT.CAPTURE.REFUNDED reports it once it has.
func (g *Gateway) Refund(ctx context.Context, cfg plugin.Config, ref string, amt money.Amount, currency string) (gateway.Event, error) {
	if !validID(ref) {
		return gateway.Event{}, fmt.Errorf("%w: paypal capture %q", gateway.ErrInvalid, ref)
	}
	if amt <= 0 || !gateway.ValidCurrency(currency) {
		return gateway.Event{}, fmt.Errorf("%w: refund of %d %q", gateway.ErrInvalid, amt, currency)
	}
	var c capture
	if err := g.call(ctx, cfg, http.MethodGet, "/v2/payments/captures/"+url.PathEscape(ref), "", nil, &c); err != nil {
		return gateway.Event{}, fmt.Errorf("paypal: fetching capture: %w", err)
	}
	if c.Amount == nil || !gateway.SameCurrency(c.Amount.Currency, currency) {
		return gateway.Event{}, fmt.Errorf("%w: paypal capture %s is not in %s", gateway.ErrMismatch, ref, strings.ToUpper(currency))
	}
	inv, _ := invoiceOf(c.CustomID)
	value, err := format(amt, currency, gateway.Decimals(currency))
	if err != nil {
		return gateway.Event{}, err
	}
	req := map[string]any{"amount": amount{Currency: strings.ToUpper(currency), Value: value}}
	if inv > 0 {
		req["custom_id"] = strconv.FormatInt(inv, 10)
	}
	var rf refund
	if err := g.call(ctx, cfg, http.MethodPost, "/v2/payments/captures/"+url.PathEscape(ref)+"/refund", newRequestID(), req, &rf); err != nil {
		return gateway.Event{}, fmt.Errorf("paypal: refunding capture: %w", err)
	}
	e, err := refundEvent(&rf, &c, inv)
	if err != nil {
		return gateway.Event{}, err
	}
	if e.Amount != amt {
		return gateway.Event{}, fmt.Errorf("%w: paypal refunded %s, asked %s", gateway.ErrMismatch, rf.Amount.Value, value)
	}
	return e, nil
}

// refundEvent converts a completed refund of capture c into a refund event.
func refundEvent(rf *refund, c *capture, inv int64) (gateway.Event, error) {
	switch {
	case rf.Status == "PENDING":
		return gateway.Event{}, fmt.Errorf("paypal: refund %s: %w", rf.ID, gateway.ErrPending)
	case rf.Status != "COMPLETED":
		return gateway.Event{}, fmt.Errorf("paypal: refund %s is %s", rf.ID, rf.Status)
	case !validID(rf.ID) || rf.Amount == nil || c.Amount == nil:
		return gateway.Event{}, fmt.Errorf("%w: paypal refund %q", gateway.ErrInvalid, rf.ID)
	case !gateway.SameCurrency(rf.Amount.Currency, c.Amount.Currency):
		return gateway.Event{}, fmt.Errorf("%w: paypal refund %s in %s of a %s capture", gateway.ErrMismatch,
			rf.ID, rf.Amount.Currency, c.Amount.Currency)
	}
	if p := up(rf.Links); p != "" && p != c.ID {
		return gateway.Event{}, fmt.Errorf("%w: paypal refund %s is not of capture %s", gateway.ErrMismatch, rf.ID, c.ID)
	}
	amt, err := parse(*rf.Amount)
	if err != nil {
		return gateway.Event{}, err
	}
	if amt <= 0 {
		return gateway.Event{}, fmt.Errorf("%w: paypal refund %s of %s", gateway.ErrInvalid, rf.ID, rf.Amount.Value)
	}
	return gateway.Event{Kind: gateway.Refund, InvoiceID: inv, Ref: rf.ID, ParentRef: c.ID, Amount: amt,
		Currency: strings.ToUpper(rf.Amount.Currency)}, nil
}

// up returns the ID of the capture a refund links up to.
func up(links []link) string {
	for _, l := range links {
		if l.Rel != "up" {
			continue
		}
		u, err := url.Parse(l.Href)
		if err != nil {
			return ""
		}
		dir, id, _ := strings.Cut(strings.TrimPrefix(u.Path, "/v2/payments/"), "/")
		if dir == "captures" && validID(id) {
			return id
		}
	}
	return ""
}

// noDecimals lists currencies PayPal accepts only as whole units, although
// ISO 4217 gives them a minor unit.
var noDecimals = map[string]bool{"HUF": true, "TWD": true}

// format renders a in PayPal's decimal string form.
func format(a money.Amount, currency string, decimals int) (string, error) {
	if noDecimals[strings.ToUpper(currency)] {
		var unit money.Amount = 1
		for range decimals {
			unit *= 10
		}
		if a%unit != 0 {
			return "", fmt.Errorf("%w: paypal takes whole %s amounts only", gateway.ErrInvalid, strings.ToUpper(currency))
		}
		return (a / unit).Format(0), nil
	}
	return a.Format(decimals), nil
}

// parse reads a PayPal amount in its currency's minor units.
func parse(a amount) (money.Amount, error) {
	if !gateway.ValidCurrency(a.Currency) {
		return 0, fmt.Errorf("%w: paypal currency %q", gateway.ErrInvalid, a.Currency)
	}
	v, err := money.Parse(a.Value, gateway.Decimals(a.Currency))
	if err != nil || strings.ContainsAny(a.Value, ", +") {
		return 0, fmt.Errorf("%w: paypal amount %q", gateway.ErrInvalid, a.Value)
	}
	return v, nil
}

// invoiceOf reads the invoice ID this gateway stores in custom_id.
func invoiceOf(s string) (int64, bool) {
	n, err := strconv.ParseInt(s, 10, 64)
	return n, err == nil && n > 0
}

// validID reports whether s looks like a PayPal object ID, which keeps
// identifiers from the outside world from altering an API path.
func validID(s string) bool {
	if s == "" || len(s) > 64 {
		return false
	}
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case 'A' <= c && c <= 'Z', 'a' <= c && c <= 'z', '0' <= c && c <= '9', c == '-', c == '_':
		default:
			return false
		}
	}
	return true
}

// clip shortens s to at most n bytes without splitting a UTF-8 sequence.
func clip(s string, n int) string {
	if len(s) <= n {
		return s
	}
	for n > 0 && s[n]&0xC0 == 0x80 {
		n--
	}
	return s[:n]
}

// newRequestID returns a random PayPal-Request-Id, so that a request the
// HTTP client retries is not applied twice.
func newRequestID() string {
	var b [16]byte
	rand.Read(b[:])
	return hex.EncodeToString(b[:])
}
