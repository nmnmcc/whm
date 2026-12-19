package stripe

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/stripe/stripe-go/v87/webhook"

	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
)

var (
	_ gateway.Gateway        = (*Gateway)(nil)
	_ gateway.WebhookHandler = (*Gateway)(nil)
	_ gateway.Capturer       = (*Gateway)(nil)
	_ gateway.Refunder       = (*Gateway)(nil)
)

const secret = "whsec_test_secret"

var cfg = plugin.Config{"secret_key": "sk_test_123", "webhook_secret": secret}

func withCards() plugin.Config {
	c := plugin.Config{"save_cards": "1"}
	for k, v := range cfg {
		c[k] = v
	}
	return c
}

var testInvoice = gateway.Invoice{
	ID: 42, Number: "2026-0042", Currency: "USD", Decimals: 2, Balance: 12345,
	Description: "Hosting", ClientID: 7, ClientEmail: "a@example.com", ClientName: "Ada",
	ReturnURL: "https://billing.example.com/invoice/42?paid=1", CancelURL: "https://billing.example.com/invoice/42",
}

// fakeAPI is a fake Stripe API. Each route answers with a fixed JSON body, and
// every request's form is recorded for inspection.
type fakeAPI struct {
	t      *testing.T
	routes map[string]string // "METHOD /path" -> JSON response
	status map[string]int    // optional non-200 status per route
	calls  map[string][]map[string]string
}

func newAPI(t *testing.T, routes map[string]string) (*Gateway, *fakeAPI) {
	a := &fakeAPI{t: t, routes: routes, status: map[string]int{}, calls: map[string][]map[string]string{}}
	srv := httptest.NewServer(a)
	t.Cleanup(srv.Close)
	return newWithURL(srv.URL, srv.Client()), a
}

func (a *fakeAPI) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	if r.Header.Get("Authorization") != "Bearer sk_test_123" {
		a.t.Errorf("%s %s: authorization %q", r.Method, r.URL.Path, r.Header.Get("Authorization"))
	}
	if err := r.ParseForm(); err != nil {
		a.t.Errorf("parse form: %v", err)
	}
	key := r.Method + " " + r.URL.Path
	form := map[string]string{}
	for k, v := range r.Form {
		form[k] = v[0]
	}
	a.calls[key] = append(a.calls[key], form)
	body, ok := a.routes[key]
	if !ok {
		a.t.Errorf("unexpected request %s", key)
		w.WriteHeader(http.StatusNotFound)
		io.WriteString(w, `{"error":{"type":"invalid_request_error","message":"no route"}}`)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	if st := a.status[key]; st != 0 {
		w.WriteHeader(st)
	}
	io.WriteString(w, body)
}

func (a *fakeAPI) form(key string) map[string]string {
	a.t.Helper()
	if len(a.calls[key]) != 1 {
		a.t.Fatalf("%s called %d times", key, len(a.calls[key]))
	}
	return a.calls[key][0]
}

func wantForm(t *testing.T, got map[string]string, want map[string]string) {
	t.Helper()
	for k, v := range want {
		if got[k] != v {
			t.Errorf("form[%s] = %q, want %q", k, got[k], v)
		}
	}
}

func TestCheckout(t *testing.T) {
	session := `{"id":"cs_test_1","object":"checkout.session","url":"https://checkout.stripe.com/c/pay/cs_test_1"}`
	t.Run("guest", func(t *testing.T) {
		g, a := newAPI(t, map[string]string{"POST /v1/checkout/sessions": session})
		co, err := g.Checkout(context.Background(), cfg, testInvoice)
		if err != nil {
			t.Fatal(err)
		}
		if co.RedirectURL != "https://checkout.stripe.com/c/pay/cs_test_1" || co.HTML != "" {
			t.Fatalf("checkout = %+v", co)
		}
		f := a.form("POST /v1/checkout/sessions")
		wantForm(t, f, map[string]string{
			"mode":                 "payment",
			"client_reference_id":  "42",
			"metadata[invoice_id]": "42",
			"payment_intent_data[metadata][invoice_id]":     "42",
			"line_items[0][quantity]":                       "1",
			"line_items[0][price_data][currency]":           "usd",
			"line_items[0][price_data][unit_amount]":        "12345",
			"line_items[0][price_data][product_data][name]": "Invoice #2026-0042",
			"success_url":    testInvoice.ReturnURL,
			"cancel_url":     testInvoice.CancelURL,
			"customer_email": "a@example.com",
		})
		if _, ok := f["payment_intent_data[setup_future_usage]"]; ok {
			t.Error("setup_future_usage set without save_cards")
		}
	})
	t.Run("zero-decimal currency", func(t *testing.T) {
		g, a := newAPI(t, map[string]string{"POST /v1/checkout/sessions": session})
		inv := testInvoice
		inv.Currency, inv.Decimals, inv.Balance = "JPY", 0, 5000
		if _, err := g.Checkout(context.Background(), cfg, inv); err != nil {
			t.Fatal(err)
		}
		wantForm(t, a.form("POST /v1/checkout/sessions"), map[string]string{
			"line_items[0][price_data][currency]":    "jpy",
			"line_items[0][price_data][unit_amount]": "5000",
		})
	})
	t.Run("save cards finds customer", func(t *testing.T) {
		g, a := newAPI(t, map[string]string{
			"POST /v1/checkout/sessions": session,
			"GET /v1/customers": `{"object":"list","url":"/v1/customers","has_more":false,"data":[
				{"id":"cus_other","object":"customer","metadata":{"client_id":"8"}},
				{"id":"cus_mine","object":"customer","metadata":{"client_id":"7"}}]}`,
		})
		if _, err := g.Checkout(context.Background(), withCards(), testInvoice); err != nil {
			t.Fatal(err)
		}
		wantForm(t, a.form("GET /v1/customers"), map[string]string{"email": "a@example.com"})
		f := a.form("POST /v1/checkout/sessions")
		wantForm(t, f, map[string]string{
			"customer": "cus_mine",
			"payment_intent_data[setup_future_usage]": "off_session",
		})
		if _, ok := f["customer_email"]; ok {
			t.Error("customer_email sent with customer")
		}
	})
	t.Run("save cards creates customer", func(t *testing.T) {
		g, a := newAPI(t, map[string]string{
			"POST /v1/checkout/sessions": session,
			"GET /v1/customers":          `{"object":"list","url":"/v1/customers","has_more":false,"data":[]}`,
			"POST /v1/customers":         `{"id":"cus_new","object":"customer"}`,
		})
		if _, err := g.Checkout(context.Background(), withCards(), testInvoice); err != nil {
			t.Fatal(err)
		}
		wantForm(t, a.form("POST /v1/customers"), map[string]string{
			"email": "a@example.com", "name": "Ada", "metadata[client_id]": "7",
		})
		wantForm(t, a.form("POST /v1/checkout/sessions"), map[string]string{"customer": "cus_new"})
	})
	t.Run("api error", func(t *testing.T) {
		g, a := newAPI(t, map[string]string{"POST /v1/checkout/sessions": `{"error":{"type":"invalid_request_error","message":"bad currency"}}`})
		a.status["POST /v1/checkout/sessions"] = http.StatusBadRequest
		if _, err := g.Checkout(context.Background(), cfg, testInvoice); err == nil || strings.Contains(err.Error(), "sk_test_123") {
			t.Fatalf("err = %v", err)
		}
	})
	t.Run("no url", func(t *testing.T) {
		g, _ := newAPI(t, map[string]string{"POST /v1/checkout/sessions": `{"id":"cs_1","url":"javascript:alert(1)"}`})
		if _, err := g.Checkout(context.Background(), cfg, testInvoice); !errors.Is(err, gateway.ErrInvalid) {
			t.Fatalf("err = %v", err)
		}
	})
	for _, tc := range []struct {
		name string
		cfg  plugin.Config
		mod  func(*gateway.Invoice)
	}{
		{"no key", plugin.Config{}, func(*gateway.Invoice) {}},
		{"nothing due", cfg, func(i *gateway.Invoice) { i.Balance = 0 }},
		{"decimals disagree", cfg, func(i *gateway.Invoice) { i.Currency = "JPY" }},
		{"isk refused", cfg, func(i *gateway.Invoice) { i.Currency, i.Decimals = "ISK", 0 }},
		{"no return url", cfg, func(i *gateway.Invoice) { i.ReturnURL = "" }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			g, _ := newAPI(t, nil) // any request is a test failure
			inv := testInvoice
			tc.mod(&inv)
			if _, err := g.Checkout(context.Background(), tc.cfg, inv); err == nil {
				t.Fatal("no error")
			}
		})
	}
}

// signed builds a webhook request for an event of the given type and object.
func signed(t *testing.T, typ, object string, ts time.Time, key string) *http.Request {
	t.Helper()
	body := fmt.Sprintf(`{"id":"evt_1","object":"event","api_version":"2026-12-16.endive","created":1,"livemode":false,"type":%q,"data":{"object":%s}}`, typ, object)
	if !json.Valid([]byte(body)) {
		t.Fatalf("invalid test JSON: %s", body)
	}
	p := webhook.GenerateTestSignedPayload(&webhook.UnsignedPayload{Payload: []byte(body), Secret: key, Timestamp: ts})
	r := httptest.NewRequest(http.MethodPost, "/webhook/stripe", strings.NewReader(body))
	r.Header.Set("Stripe-Signature", p.Header)
	return r
}

const (
	paidSession = `{"id":"cs_1","object":"checkout.session","mode":"payment","payment_status":"paid","status":"complete",
		"amount_total":12345,"currency":"usd","client_reference_id":"42","metadata":{"invoice_id":"42","client_id":"7"},
		"payment_intent":"pi_1","customer":"cus_1"}`
	succeededPI = `{"id":"pi_1","object":"payment_intent","status":"succeeded","amount":12345,"amount_received":12345,
		"currency":"usd","customer":"cus_1","metadata":{"invoice_id":"42"},
		"payment_method":{"id":"pm_1","object":"payment_method","card":{"brand":"visa","display_brand":"visa","last4":"4242","exp_month":4,"exp_year":2027}}}`
	refunds = `{"object":"list","url":"/v1/refunds","has_more":false,"data":[
		{"id":"re_1","object":"refund","amount":1000,"currency":"usd","status":"succeeded","payment_intent":"pi_1"},
		{"id":"re_2","object":"refund","amount":500,"currency":"usd","status":"pending","payment_intent":"pi_1"}]}`
)

func TestWebhook(t *testing.T) {
	now := time.Now()
	payment := gateway.Event{Kind: gateway.Payment, InvoiceID: 42, Ref: "pi_1", Amount: 12345, Currency: "USD"}
	for _, tc := range []struct {
		name   string
		cfg    plugin.Config
		req    func(t *testing.T) *http.Request
		routes map[string]string
		want   []gateway.Event
		err    error // nil: success; errAny: any error
	}{
		{
			name: "session paid",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", paidSession, now, secret)
			},
			want: []gateway.Event{payment},
		},
		{
			name: "async payment succeeded",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.async_payment_succeeded", paidSession, now, secret)
			},
			want: []gateway.Event{payment},
		},
		{
			name: "session paid saves card",
			cfg:  withCards(),
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", paidSession, now, secret)
			},
			routes: map[string]string{"GET /v1/payment_intents/pi_1": succeededPI},
			want: []gateway.Event{{Kind: gateway.Payment, InvoiceID: 42, Ref: "pi_1", Amount: 12345, Currency: "USD",
				PayMethod: &gateway.PayMethod{Token: "cus_1|pm_1", Label: "Visa •••• 4242", Expires: "04/27"}}},
		},
		{
			name: "saved card intent disagrees",
			cfg:  withCards(),
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", paidSession, now, secret)
			},
			routes: map[string]string{"GET /v1/payment_intents/pi_1": strings.Replace(succeededPI,
				`"amount_received":12345`, `"amount_received":100`, 1)},
			err: gateway.ErrMismatch,
		},
		{
			name: "old api version accepted",
			req: func(t *testing.T) *http.Request {
				body := `{"id":"evt_1","object":"event","api_version":"2020-08-27","type":"checkout.session.completed","data":{"object":` + paidSession + `}}`
				p := webhook.GenerateTestSignedPayload(&webhook.UnsignedPayload{Payload: []byte(body), Secret: secret, Timestamp: now})
				r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
				r.Header.Set("Stripe-Signature", p.Header)
				return r
			},
			want: []gateway.Event{payment},
		},
		{
			name: "wrong secret",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", paidSession, now, "whsec_other")
			},
			err: errAny,
		},
		{
			name: "stale signature",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", paidSession, now.Add(-10*time.Minute), secret)
			},
			err: errAny,
		},
		{
			name: "tampered body",
			req: func(t *testing.T) *http.Request {
				r := signed(t, "checkout.session.completed", paidSession, now, secret)
				b, _ := io.ReadAll(r.Body)
				r.Body = io.NopCloser(strings.NewReader(strings.Replace(string(b), "12345", "99999", 1)))
				return r
			},
			err: errAny,
		},
		{
			name: "unsigned",
			req: func(t *testing.T) *http.Request {
				r := signed(t, "checkout.session.completed", paidSession, now, secret)
				r.Header.Del("Stripe-Signature")
				return r
			},
			err: errAny,
		},
		{
			name: "no webhook secret configured",
			cfg:  plugin.Config{"secret_key": "sk_test_123"},
			req:  func(t *testing.T) *http.Request { return signed(t, "checkout.session.completed", paidSession, now, "") },
			err:  errAny,
		},
		{
			name: "unpaid session ignored",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", strings.Replace(paidSession, `"paid"`, `"unpaid"`, 1), now, secret)
			},
		},
		{
			name: "foreign session ignored",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", strings.Replace(paidSession, `"invoice_id":"42",`, ``, 1), now, secret)
			},
		},
		{
			name: "reference mismatch",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed",
					strings.Replace(paidSession, `"client_reference_id":"42"`, `"client_reference_id":"43"`, 1), now, secret)
			},
			err: gateway.ErrMismatch,
		},
		{
			name: "unsupported currency",
			req: func(t *testing.T) *http.Request {
				return signed(t, "checkout.session.completed", strings.Replace(paidSession, `"usd"`, `"isk"`, 1), now, secret)
			},
			err: gateway.ErrInvalid,
		},
		{
			name: "irrelevant event ignored",
			req:  func(t *testing.T) *http.Request { return signed(t, "customer.created", `{"id":"cus_1"}`, now, secret) },
		},
		{
			name: "off-session payment intent",
			req: func(t *testing.T) *http.Request {
				return signed(t, "payment_intent.succeeded", succeededPI, now, secret)
			},
			want: []gateway.Event{payment},
		},
		{
			name: "foreign payment intent ignored",
			req: func(t *testing.T) *http.Request {
				return signed(t, "payment_intent.succeeded", strings.Replace(succeededPI, `"metadata":{"invoice_id":"42"}`, `"metadata":{}`, 1), now, secret)
			},
		},
		{
			name: "charge refunded",
			req: func(t *testing.T) *http.Request {
				return signed(t, "charge.refunded", `{"id":"ch_1","object":"charge","amount":12345,"amount_refunded":1500,"currency":"usd","payment_intent":"pi_1","refunded":false}`, now, secret)
			},
			routes: map[string]string{"GET /v1/payment_intents/pi_1": succeededPI, "GET /v1/refunds": refunds},
			want:   []gateway.Event{{Kind: gateway.Refund, InvoiceID: 42, Ref: "re_1", ParentRef: "pi_1", Amount: 1000, Currency: "USD"}},
		},
		{
			name: "refund settled later",
			req: func(t *testing.T) *http.Request {
				return signed(t, "refund.updated", `{"id":"re_2","object":"refund","amount":500,"currency":"usd","status":"succeeded","payment_intent":"pi_1"}`, now, secret)
			},
			routes: map[string]string{"GET /v1/payment_intents/pi_1": succeededPI},
			want:   []gateway.Event{{Kind: gateway.Refund, InvoiceID: 42, Ref: "re_2", ParentRef: "pi_1", Amount: 500, Currency: "USD"}},
		},
		{
			name: "pending refund ignored",
			req: func(t *testing.T) *http.Request {
				return signed(t, "refund.created", `{"id":"re_2","object":"refund","amount":500,"currency":"usd","status":"pending","payment_intent":"pi_1"}`, now, secret)
			},
		},
		{
			name: "refund currency mismatch",
			req: func(t *testing.T) *http.Request {
				return signed(t, "refund.updated", `{"id":"re_2","object":"refund","amount":500,"currency":"eur","status":"succeeded","payment_intent":"pi_1"}`, now, secret)
			},
			routes: map[string]string{"GET /v1/payment_intents/pi_1": succeededPI},
			err:    gateway.ErrMismatch,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			g, _ := newAPI(t, tc.routes)
			c := tc.cfg
			if c == nil {
				c = cfg
			}
			got, err := g.Webhook(context.Background(), c, tc.req(t))
			checkErr(t, err, tc.err)
			if err != nil {
				return
			}
			if !eventsEqual(got, tc.want) {
				t.Fatalf("events = %s\nwant     %s", dump(got), dump(tc.want))
			}
		})
	}
}

// A replayed notification yields the same reference, which the core uses
// to record the money once.
func TestWebhookReplay(t *testing.T) {
	g, _ := newAPI(t, nil)
	var refs []string
	for i := 0; i < 2; i++ {
		ev, err := g.Webhook(context.Background(), cfg, signed(t, "checkout.session.completed", paidSession, time.Now(), secret))
		if err != nil || len(ev) != 1 {
			t.Fatalf("delivery %d: %v %v", i, ev, err)
		}
		refs = append(refs, ev[0].Ref)
	}
	if refs[0] != refs[1] {
		t.Fatalf("replay changed reference: %v", refs)
	}
}

func TestCapture(t *testing.T) {
	pm := gateway.PayMethod{Token: "cus_1|pm_1"}
	for _, tc := range []struct {
		name string
		pm   gateway.PayMethod
		resp string
		code int
		err  error
	}{
		{name: "succeeded", resp: succeededPI},
		{name: "processing", resp: strings.Replace(succeededPI, `"succeeded"`, `"processing"`, 1), err: gateway.ErrPending},
		{name: "requires action", resp: strings.Replace(succeededPI, `"succeeded"`, `"requires_action"`, 1), err: errAny},
		{name: "declined", code: http.StatusPaymentRequired,
			resp: `{"error":{"type":"card_error","code":"card_declined","message":"Your card was declined."}}`, err: errAny},
		{name: "amount mismatch", resp: strings.Replace(succeededPI, `"amount_received":12345`, `"amount_received":12344`, 1), err: gateway.ErrMismatch},
		{name: "currency mismatch", resp: strings.Replace(succeededPI, `"usd"`, `"eur"`, 1), err: gateway.ErrMismatch},
		{name: "other invoice", resp: strings.Replace(succeededPI, `"invoice_id":"42"`, `"invoice_id":"41"`, 1), err: gateway.ErrMismatch},
		{name: "malformed token", pm: gateway.PayMethod{Token: "pm_1"}, err: gateway.ErrInvalid},
		{name: "token injection", pm: gateway.PayMethod{Token: "cus_1&amount=1|pm_1"}, err: gateway.ErrInvalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			routes := map[string]string{}
			if tc.resp != "" {
				routes["POST /v1/payment_intents"] = tc.resp
			}
			g, a := newAPI(t, routes)
			if tc.code != 0 {
				a.status["POST /v1/payment_intents"] = tc.code
			}
			p := pm
			if tc.pm.Token != "" {
				p = tc.pm
			}
			e, err := g.Capture(context.Background(), cfg, testInvoice, p)
			checkErr(t, err, tc.err)
			if err != nil {
				return
			}
			want := gateway.Event{Kind: gateway.Payment, InvoiceID: 42, Ref: "pi_1", Amount: 12345, Currency: "USD"}
			if !eventsEqual([]gateway.Event{e}, []gateway.Event{want}) {
				t.Fatalf("event = %+v", e)
			}
			wantForm(t, a.form("POST /v1/payment_intents"), map[string]string{
				"amount": "12345", "currency": "usd", "customer": "cus_1", "payment_method": "pm_1",
				"confirm": "true", "off_session": "true", "metadata[invoice_id]": "42",
			})
		})
	}
}

func TestRefund(t *testing.T) {
	for _, tc := range []struct {
		name   string
		ref    string
		amount money.Amount
		cur    string
		refund string
		err    error
	}{
		{name: "succeeded", ref: "pi_1", amount: 1000, cur: "usd",
			refund: `{"id":"re_1","object":"refund","amount":1000,"currency":"usd","status":"succeeded","payment_intent":"pi_1"}`},
		{name: "pending", ref: "pi_1", amount: 1000, cur: "USD",
			refund: `{"id":"re_1","object":"refund","amount":1000,"currency":"usd","status":"pending","payment_intent":"pi_1"}`, err: gateway.ErrPending},
		{name: "failed", ref: "pi_1", amount: 1000, cur: "USD",
			refund: `{"id":"re_1","object":"refund","amount":1000,"currency":"usd","status":"failed","payment_intent":"pi_1"}`, err: errAny},
		{name: "amount mismatch", ref: "pi_1", amount: 1000, cur: "USD",
			refund: `{"id":"re_1","object":"refund","amount":999,"currency":"usd","status":"succeeded","payment_intent":"pi_1"}`, err: gateway.ErrMismatch},
		{name: "currency mismatch", ref: "pi_1", amount: 1000, cur: "EUR", err: gateway.ErrMismatch},
		{name: "bad ref", ref: "pi_1/../../v1/charges", amount: 1000, cur: "USD", err: gateway.ErrInvalid},
		{name: "zero", ref: "pi_1", amount: 0, cur: "USD", err: gateway.ErrInvalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			routes := map[string]string{}
			if tc.ref == "pi_1" && tc.amount > 0 {
				routes["GET /v1/payment_intents/pi_1"] = succeededPI
			}
			if tc.refund != "" {
				routes["POST /v1/refunds"] = tc.refund
			}
			g, a := newAPI(t, routes)
			e, err := g.Refund(context.Background(), cfg, tc.ref, tc.amount, tc.cur)
			checkErr(t, err, tc.err)
			if err != nil {
				return
			}
			want := gateway.Event{Kind: gateway.Refund, InvoiceID: 42, Ref: "re_1", ParentRef: "pi_1", Amount: 1000, Currency: "USD"}
			if !eventsEqual([]gateway.Event{e}, []gateway.Event{want}) {
				t.Fatalf("event = %+v", e)
			}
			wantForm(t, a.form("POST /v1/refunds"), map[string]string{
				"payment_intent": "pi_1", "amount": "1000", "metadata[invoice_id]": "42",
			})
		})
	}
}

func TestParseToken(t *testing.T) {
	for _, tc := range []struct {
		tok    string
		cus, m string
	}{
		{"cus_ABC123|pm_XYZ_9", "cus_ABC123", "pm_XYZ_9"},
		{"cus_|pm_1", "", ""},
		{"cus_1|", "", ""},
		{"cus_1|pm_1|x", "", ""},
		{"pm_1|cus_1", "", ""},
		{"", "", ""},
	} {
		c, m, err := parseToken(tc.tok)
		if c != tc.cus || m != tc.m || (err == nil) != (tc.cus != "") {
			t.Errorf("parseToken(%q) = %q, %q, %v", tc.tok, c, m, err)
		}
	}
}

var errAny = errors.New("any error")

func checkErr(t *testing.T, err, want error) {
	t.Helper()
	switch {
	case want == nil && err != nil:
		t.Fatalf("unexpected error: %v", err)
	case errors.Is(want, errAny) && err == nil, want != nil && !errors.Is(want, errAny) && !errors.Is(err, want):
		t.Fatalf("err = %v, want %v", err, want)
	case err != nil && strings.Contains(err.Error(), "sk_test_123"):
		t.Fatalf("error leaks secret: %v", err)
	}
}

func eventsEqual(a, b []gateway.Event) bool { return dump(a) == dump(b) }

func dump(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}
