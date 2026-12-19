package paypal

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
)

var (
	_ gateway.Gateway        = (*Gateway)(nil)
	_ gateway.ReturnHandler  = (*Gateway)(nil)
	_ gateway.WebhookHandler = (*Gateway)(nil)
	_ gateway.Refunder       = (*Gateway)(nil)
)

var cfg = plugin.Config{"client_id": "cid", "secret": "s3cret", "webhook_id": "WH-1"}

var testInvoice = gateway.Invoice{
	ID: 42, Number: "2026-0042", Currency: "USD", Decimals: 2, Balance: 12345,
	ReturnURL: "https://billing.example.com/pay/paypal/return/42", CancelURL: "https://billing.example.com/invoice/42",
}

type reply struct {
	status int
	body   string
}

// fake is a PayPal API. Routes answer with fixed replies; request bodies
// are recorded per route.
type fake struct {
	t      *testing.T
	mu     sync.Mutex
	routes map[string]reply
	bodies map[string][]string
	tokens int // access tokens issued
	reject int // answer this many authenticated calls with 401
}

func newFake(t *testing.T, routes map[string]reply) (*Gateway, *fake) {
	f := &fake{t: t, routes: routes, bodies: map[string][]string{}}
	srv := httptest.NewServer(f)
	t.Cleanup(srv.Close)
	g := New()
	g.baseURL, g.hc = srv.URL, srv.Client()
	return g, f
}

func (f *fake) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	f.mu.Lock()
	defer f.mu.Unlock()
	b, _ := io.ReadAll(r.Body)
	key := r.Method + " " + r.URL.Path
	w.Header().Set("Content-Type", "application/json")
	if key == "POST /v1/oauth2/token" {
		if id, secret, ok := r.BasicAuth(); !ok || id != "cid" || secret != "s3cret" {
			w.WriteHeader(http.StatusUnauthorized)
			io.WriteString(w, `{"error":"invalid_client"}`)
			return
		}
		if string(b) != "grant_type=client_credentials" {
			f.t.Errorf("token request body %q", b)
		}
		f.tokens++
		fmt.Fprintf(w, `{"access_token":"tok-%d","token_type":"Bearer","expires_in":32400}`, f.tokens)
		return
	}
	if want := fmt.Sprintf("Bearer tok-%d", f.tokens); r.Header.Get("Authorization") != want {
		f.t.Errorf("%s: authorization %q, want %q", key, r.Header.Get("Authorization"), want)
	}
	if f.reject > 0 {
		f.reject--
		w.WriteHeader(http.StatusUnauthorized)
		io.WriteString(w, `{"error":"invalid_token"}`)
		return
	}
	f.bodies[key] = append(f.bodies[key], string(b))
	rep, ok := f.routes[key]
	if !ok {
		f.t.Errorf("unexpected request %s", key)
		w.WriteHeader(http.StatusNotFound)
		return
	}
	if rep.status != 0 {
		w.WriteHeader(rep.status)
	}
	io.WriteString(w, rep.body)
}

func (f *fake) body(key string) map[string]any {
	f.t.Helper()
	f.mu.Lock()
	defer f.mu.Unlock()
	if len(f.bodies[key]) != 1 {
		f.t.Fatalf("%s called %d times", key, len(f.bodies[key]))
	}
	var m map[string]any
	if err := json.Unmarshal([]byte(f.bodies[key][0]), &m); err != nil {
		f.t.Fatalf("%s: %v", key, err)
	}
	return m
}

func (f *fake) count(key string) int {
	f.mu.Lock()
	defer f.mu.Unlock()
	return len(f.bodies[key])
}

// at walks a decoded JSON document: at(m, "purchase_units", 0, "custom_id").
func at(v any, path ...any) any {
	for _, p := range path {
		switch k := p.(type) {
		case string:
			m, _ := v.(map[string]any)
			v = m[k]
		case int:
			a, _ := v.([]any)
			if k >= len(a) {
				return nil
			}
			v = a[k]
		}
	}
	return v
}

const created = `{"id":"ORDER1","status":"PAYER_ACTION_REQUIRED","links":[
	{"href":"https://api-m.paypal.com/v2/checkout/orders/ORDER1","rel":"self","method":"GET"},
	{"href":"https://www.paypal.com/checkoutnow?token=ORDER1","rel":"payer-action","method":"GET"}]}`

func TestCheckout(t *testing.T) {
	for _, tc := range []struct {
		name  string
		inv   func(*gateway.Invoice)
		reply reply
		value string // expected amount value
		cur   string
		err   error
	}{
		{name: "usd", reply: reply{body: created}, value: "123.45", cur: "USD"},
		{name: "jpy", inv: func(i *gateway.Invoice) { i.Currency, i.Decimals, i.Balance = "JPY", 0, 5000 },
			reply: reply{body: created}, value: "5000", cur: "JPY"},
		{name: "huf whole", inv: func(i *gateway.Invoice) { i.Currency, i.Balance = "huf", 100000 },
			reply: reply{body: created}, value: "1000", cur: "HUF"},
		{name: "huf fractional", inv: func(i *gateway.Invoice) { i.Currency, i.Balance = "HUF", 100050 }, err: gateway.ErrInvalid},
		{name: "legacy approve link", reply: reply{body: `{"id":"ORDER1","status":"CREATED","links":[{"href":"https://www.paypal.com/checkoutnow?token=ORDER1","rel":"approve"}]}`},
			value: "123.45", cur: "USD"},
		{name: "no link", reply: reply{body: `{"id":"ORDER1","status":"CREATED","links":[{"href":"http://evil/","rel":"approve"}]}`}, err: gateway.ErrInvalid},
		{name: "api error", reply: reply{status: 422, body: `{"name":"UNPROCESSABLE_ENTITY","details":[{"issue":"CURRENCY_NOT_SUPPORTED"}],"debug_id":"abc"}`}, err: errAny},
		{name: "decimals disagree", inv: func(i *gateway.Invoice) { i.Currency = "JPY" }, err: gateway.ErrInvalid},
		{name: "nothing due", inv: func(i *gateway.Invoice) { i.Balance = 0 }, err: gateway.ErrInvalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			routes := map[string]reply{}
			if tc.reply.body != "" {
				routes["POST /v2/checkout/orders"] = tc.reply
			}
			g, f := newFake(t, routes)
			inv := testInvoice
			if tc.inv != nil {
				tc.inv(&inv)
			}
			co, err := g.Checkout(context.Background(), cfg, inv)
			checkErr(t, err, tc.err)
			if err != nil {
				return
			}
			if co.RedirectURL != "https://www.paypal.com/checkoutnow?token=ORDER1" {
				t.Fatalf("redirect %q", co.RedirectURL)
			}
			b := f.body("POST /v2/checkout/orders")
			for _, c := range []struct {
				path []any
				want any
			}{
				{[]any{"intent"}, "CAPTURE"},
				{[]any{"purchase_units", 0, "custom_id"}, "42"},
				{[]any{"purchase_units", 0, "invoice_id"}, "2026-0042"},
				{[]any{"purchase_units", 0, "amount", "value"}, tc.value},
				{[]any{"purchase_units", 0, "amount", "currency_code"}, tc.cur},
				{[]any{"payment_source", "paypal", "experience_context", "return_url"}, inv.ReturnURL},
				{[]any{"payment_source", "paypal", "experience_context", "cancel_url"}, inv.CancelURL},
			} {
				if got := at(b, c.path...); got != c.want {
					t.Errorf("%v = %v, want %v", c.path, got, c.want)
				}
			}
		})
	}
}

func TestTokenCache(t *testing.T) {
	g, f := newFake(t, map[string]reply{"POST /v2/checkout/orders": {body: created}})
	now := time.Now()
	g.now = func() time.Time { return now }
	for range 3 {
		if _, err := g.Checkout(context.Background(), cfg, testInvoice); err != nil {
			t.Fatal(err)
		}
	}
	if f.tokens != 1 {
		t.Fatalf("issued %d tokens, want 1", f.tokens)
	}
	now = now.Add(9 * time.Hour) // past expires_in minus the safety margin
	if _, err := g.Checkout(context.Background(), cfg, testInvoice); err != nil {
		t.Fatal(err)
	}
	if f.tokens != 2 {
		t.Fatalf("issued %d tokens after expiry, want 2", f.tokens)
	}
	f.reject = 1 // token revoked at PayPal: renewed and retried once
	if _, err := g.Checkout(context.Background(), cfg, testInvoice); err != nil {
		t.Fatal(err)
	}
	if f.tokens != 3 {
		t.Fatalf("issued %d tokens after revocation, want 3", f.tokens)
	}
	f.reject = 2 // still rejected after renewal: give up
	if _, err := g.Checkout(context.Background(), cfg, testInvoice); err == nil {
		t.Fatal("no error")
	}
	bad := plugin.Config{"client_id": "cid", "secret": "wrong"}
	if _, err := g.Checkout(context.Background(), bad, testInvoice); err == nil || strings.Contains(err.Error(), "wrong") {
		t.Fatalf("bad credentials: %v", err)
	}
}

func orderJSON(status, value, currency, custom, captures string) string {
	return fmt.Sprintf(`{"id":"ORDER1","status":%q,"purchase_units":[{"reference_id":"default","custom_id":%q,
		"amount":{"currency_code":%q,"value":%q},"payments":{"captures":[%s]}}]}`, status, custom, currency, value, captures)
}

func captureJSON(status, value, currency string) string {
	return fmt.Sprintf(`{"id":"CAP1","status":%q,"amount":{"currency_code":%q,"value":%q},"custom_id":"42",
		"seller_receivable_breakdown":{"gross_amount":{"currency_code":%q,"value":%q},"paypal_fee":{"currency_code":%q,"value":"3.88"}}}`,
		status, currency, value, currency, value, currency)
}

func returnRequest(token string) *http.Request {
	return httptest.NewRequest(http.MethodGet, "/pay/paypal/return/42?token="+token+"&PayerID=PAYER", nil)
}

func TestReturn(t *testing.T) {
	approved := orderJSON("APPROVED", "123.45", "USD", "42", "")
	done := orderJSON("COMPLETED", "123.45", "USD", "42", captureJSON("COMPLETED", "123.45", "USD"))
	paid := []gateway.Event{{Kind: gateway.Payment, InvoiceID: 42, Ref: "CAP1", Amount: 12345, Fee: 388, Currency: "USD"}}
	for _, tc := range []struct {
		name     string
		token    string
		get      string
		capture  *reply
		get2     string // order after ORDER_ALREADY_CAPTURED
		want     []gateway.Event
		err      error
		captures int
	}{
		{name: "captured", get: approved, capture: &reply{status: 201, body: done}, want: paid, captures: 1},
		{name: "reloaded after capture", get: done, want: paid},
		{name: "already captured race", get: approved,
			capture: &reply{status: 422, body: `{"name":"UNPROCESSABLE_ENTITY","details":[{"issue":"ORDER_ALREADY_CAPTURED"}]}`},
			get2:    done, want: paid, captures: 1},
		{name: "other invoice", get: orderJSON("APPROVED", "123.45", "USD", "41", ""), err: gateway.ErrMismatch},
		{name: "amount differs", get: orderJSON("APPROVED", "1.00", "USD", "42", ""), err: gateway.ErrMismatch},
		{name: "currency differs", get: orderJSON("APPROVED", "123.45", "EUR", "42", ""), err: gateway.ErrMismatch},
		{name: "captured less", get: approved,
			capture: &reply{status: 201, body: orderJSON("COMPLETED", "123.45", "USD", "42", captureJSON("COMPLETED", "100.00", "USD"))},
			err:     gateway.ErrMismatch, captures: 1},
		{name: "capture pending", get: approved,
			capture: &reply{status: 201, body: orderJSON("COMPLETED", "123.45", "USD", "42", captureJSON("PENDING", "123.45", "USD"))},
			err:     gateway.ErrPending, captures: 1},
		{name: "capture declined", get: approved,
			capture: &reply{status: 422, body: `{"name":"UNPROCESSABLE_ENTITY","details":[{"issue":"INSTRUMENT_DECLINED"}]}`},
			err:     errAny, captures: 1},
		{name: "not approved", get: orderJSON("PAYER_ACTION_REQUIRED", "123.45", "USD", "42", ""), err: errAny},
		{name: "malformed amount", get: orderJSON("APPROVED", "12.345", "USD", "42", ""), err: gateway.ErrInvalid},
		{name: "no token", token: "-", err: gateway.ErrInvalid},
		{name: "path injection", token: "..%2F..%2Fv1%2Fx", err: gateway.ErrInvalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			routes := map[string]reply{}
			if tc.get != "" {
				routes["GET /v2/checkout/orders/ORDER1"] = reply{body: tc.get}
			}
			if tc.capture != nil {
				routes["POST /v2/checkout/orders/ORDER1/capture"] = *tc.capture
			}
			g, f := newFake(t, routes)
			if tc.get2 != "" {
				g.hc.Transport = &swap{rt: g.hc.Transport, after: "/capture", f: f, body: tc.get2}
			}
			tok := tc.token
			if tok == "" {
				tok = "ORDER1"
			} else if tok == "-" {
				tok = ""
			}
			got, err := g.Return(context.Background(), cfg, testInvoice, returnRequest(tok))
			checkErr(t, err, tc.err)
			if n := f.count("POST /v2/checkout/orders/ORDER1/capture"); n != tc.captures {
				t.Errorf("captured %d times, want %d", n, tc.captures)
			}
			if err == nil && dump(got) != dump(tc.want) {
				t.Fatalf("events %s, want %s", dump(got), dump(tc.want))
			}
		})
	}
}

// swap replaces the fake's GET order reply once a request whose path ends
// in after has been made, modelling an order that changes state.
type swap struct {
	rt    http.RoundTripper
	after string
	f     *fake
	body  string
}

func (s *swap) RoundTrip(r *http.Request) (*http.Response, error) {
	resp, err := s.rt.RoundTrip(r)
	if strings.HasSuffix(r.URL.Path, s.after) {
		s.f.mu.Lock()
		s.f.routes["GET /v2/checkout/orders/ORDER1"] = reply{body: s.body}
		s.f.mu.Unlock()
	}
	return resp, err
}

func webhookRequest(body, sig string) *http.Request {
	r := httptest.NewRequest(http.MethodPost, "/webhook/paypal", strings.NewReader(body))
	r.Header.Set("Paypal-Auth-Algo", "SHA256withRSA")
	r.Header.Set("Paypal-Cert-Url", "https://api.paypal.com/v1/notifications/certs/CERT-1")
	r.Header.Set("Paypal-Transmission-Id", "T-1")
	r.Header.Set("Paypal-Transmission-Sig", sig)
	r.Header.Set("Paypal-Transmission-Time", "2026-12-19T10:00:00Z")
	return r
}

func event(typ, resource string) string {
	return fmt.Sprintf(`{"id":"WH-EV-1","event_version":"1.0","event_type":%q,  "summary":"a & b <c>","resource":%s}`, typ, resource)
}

const refundJSON = `{"id":"REF1","status":"COMPLETED","amount":{"currency_code":"USD","value":"10.00"},
	"links":[{"rel":"self","href":"https://api.paypal.com/v2/payments/refunds/REF1"},
	{"rel":"up","href":"https://api.paypal.com/v2/payments/captures/CAP1"}]}`

func TestWebhook(t *testing.T) {
	refund := []gateway.Event{{Kind: gateway.Refund, InvoiceID: 42, Ref: "REF1", ParentRef: "CAP1", Amount: 1000, Currency: "USD"}}
	for _, tc := range []struct {
		name    string
		body    string
		sig     string
		cfg     plugin.Config
		capture string // GET capture reply
		want    []gateway.Event
		err     error
	}{
		{name: "capture completed", body: event("PAYMENT.CAPTURE.COMPLETED", captureJSON("COMPLETED", "123.45", "USD")),
			want: []gateway.Event{{Kind: gateway.Payment, InvoiceID: 42, Ref: "CAP1", Amount: 12345, Fee: 388, Currency: "USD"}}},
		{name: "forged", sig: "bad", body: event("PAYMENT.CAPTURE.COMPLETED", captureJSON("COMPLETED", "123.45", "USD")), err: errAny},
		{name: "unsigned", sig: "-", body: event("PAYMENT.CAPTURE.COMPLETED", captureJSON("COMPLETED", "123.45", "USD")), err: gateway.ErrInvalid},
		{name: "no webhook id", cfg: plugin.Config{"client_id": "cid", "secret": "s3cret"},
			body: event("PAYMENT.CAPTURE.COMPLETED", captureJSON("COMPLETED", "123.45", "USD")), err: errAny},
		{name: "not json", body: `{"id":`, err: gateway.ErrInvalid},
		{name: "foreign capture ignored", body: event("PAYMENT.CAPTURE.COMPLETED",
			strings.Replace(captureJSON("COMPLETED", "123.45", "USD"), `"custom_id":"42",`, ``, 1))},
		{name: "bad amount", body: event("PAYMENT.CAPTURE.COMPLETED", captureJSON("COMPLETED", "1e3", "USD")), err: gateway.ErrInvalid},
		{name: "refunded", body: event("PAYMENT.CAPTURE.REFUNDED", refundJSON),
			capture: captureJSON("PARTIALLY_REFUNDED", "123.45", "USD"), want: refund},
		{name: "refund of foreign capture ignored", body: event("PAYMENT.CAPTURE.REFUNDED", refundJSON),
			capture: strings.Replace(captureJSON("REFUNDED", "123.45", "USD"), `"custom_id":"42",`, ``, 1)},
		{name: "refund pending ignored", body: event("PAYMENT.CAPTURE.REFUNDED", strings.Replace(refundJSON, "COMPLETED", "PENDING", 1)),
			capture: captureJSON("COMPLETED", "123.45", "USD")},
		{name: "refund currency differs", body: event("PAYMENT.CAPTURE.REFUNDED", strings.Replace(refundJSON, `"USD"`, `"EUR"`, 1)),
			capture: captureJSON("COMPLETED", "123.45", "USD"), err: gateway.ErrMismatch},
		{name: "refund without parent", body: event("PAYMENT.CAPTURE.REFUNDED", `{"id":"REF1","status":"COMPLETED","amount":{"currency_code":"USD","value":"1.00"}}`),
			err: gateway.ErrInvalid},
		{name: "irrelevant event", body: event("CHECKOUT.ORDER.APPROVED", `{"id":"ORDER1"}`)},
	} {
		t.Run(tc.name, func(t *testing.T) {
			verdict := `{"verification_status":"SUCCESS"}`
			if tc.sig == "bad" {
				verdict = `{"verification_status":"FAILURE"}`
			}
			routes := map[string]reply{"POST /v1/notifications/verify-webhook-signature": {body: verdict}}
			if tc.capture != "" {
				routes["GET /v2/payments/captures/CAP1"] = reply{body: tc.capture}
			}
			g, f := newFake(t, routes)
			c := tc.cfg
			if c == nil {
				c = cfg
			}
			sig := tc.sig
			if sig == "" {
				sig = "good"
			} else if sig == "-" {
				sig = ""
			}
			got, err := g.Webhook(context.Background(), c, webhookRequest(tc.body, sig))
			checkErr(t, err, tc.err)
			if err != nil {
				return
			}
			if dump(got) != dump(tc.want) {
				t.Fatalf("events %s, want %s", dump(got), dump(tc.want))
			}
			// The event must have been forwarded for verification verbatim.
			f.mu.Lock()
			sent := f.bodies["POST /v1/notifications/verify-webhook-signature"][0]
			f.mu.Unlock()
			if !strings.Contains(sent, `"webhook_event":`+tc.body+`}`) {
				t.Errorf("event not forwarded verbatim: %s", sent)
			}
			v := f.body("POST /v1/notifications/verify-webhook-signature")
			for k, want := range map[string]string{
				"webhook_id": "WH-1", "transmission_id": "T-1", "transmission_sig": "good",
				"auth_algo": "SHA256withRSA", "transmission_time": "2026-12-19T10:00:00Z",
				"cert_url": "https://api.paypal.com/v1/notifications/certs/CERT-1",
			} {
				if v[k] != want {
					t.Errorf("verify %s = %v, want %s", k, v[k], want)
				}
			}
		})
	}
}

func TestRefund(t *testing.T) {
	for _, tc := range []struct {
		name    string
		ref     string
		amount  money.Amount
		cur     string
		capture string
		refund  *reply
		err     error
	}{
		{name: "completed", ref: "CAP1", amount: 1000, cur: "usd", capture: captureJSON("COMPLETED", "123.45", "USD"),
			refund: &reply{status: 201, body: refundJSON}},
		{name: "pending", ref: "CAP1", amount: 1000, cur: "USD", capture: captureJSON("COMPLETED", "123.45", "USD"),
			refund: &reply{status: 201, body: strings.Replace(refundJSON, "COMPLETED", "PENDING", 1)}, err: gateway.ErrPending},
		{name: "amount differs", ref: "CAP1", amount: 1001, cur: "USD", capture: captureJSON("COMPLETED", "123.45", "USD"),
			refund: &reply{status: 201, body: refundJSON}, err: gateway.ErrMismatch},
		{name: "refused", ref: "CAP1", amount: 99999, cur: "USD", capture: captureJSON("COMPLETED", "123.45", "USD"),
			refund: &reply{status: 422, body: `{"name":"UNPROCESSABLE_ENTITY","details":[{"issue":"REFUND_AMOUNT_EXCEEDED"}]}`}, err: errAny},
		{name: "currency differs", ref: "CAP1", amount: 1000, cur: "EUR", capture: captureJSON("COMPLETED", "123.45", "USD"), err: gateway.ErrMismatch},
		{name: "bad ref", ref: "CAP1/../../x", amount: 1000, cur: "USD", err: gateway.ErrInvalid},
		{name: "zero", ref: "CAP1", amount: 0, cur: "USD", err: gateway.ErrInvalid},
	} {
		t.Run(tc.name, func(t *testing.T) {
			routes := map[string]reply{}
			if tc.capture != "" {
				routes["GET /v2/payments/captures/CAP1"] = reply{body: tc.capture}
			}
			if tc.refund != nil {
				routes["POST /v2/payments/captures/CAP1/refund"] = *tc.refund
			}
			g, f := newFake(t, routes)
			e, err := g.Refund(context.Background(), cfg, tc.ref, tc.amount, tc.cur)
			checkErr(t, err, tc.err)
			if err != nil {
				return
			}
			want := gateway.Event{Kind: gateway.Refund, InvoiceID: 42, Ref: "REF1", ParentRef: "CAP1", Amount: 1000, Currency: "USD"}
			if dump(e) != dump(want) {
				t.Fatalf("event %s", dump(e))
			}
			b := f.body("POST /v2/payments/captures/CAP1/refund")
			if at(b, "amount", "value") != "10.00" || at(b, "amount", "currency_code") != "USD" || at(b, "custom_id") != "42" {
				t.Fatalf("refund request %v", b)
			}
		})
	}
}

func TestFormatParse(t *testing.T) {
	for _, tc := range []struct {
		a     money.Amount
		cur   string
		dec   int
		value string
		ok    bool
	}{
		{12345, "USD", 2, "123.45", true},
		{5, "USD", 2, "0.05", true},
		{5000, "JPY", 0, "5000", true},
		{1234567, "KWD", 3, "1234.567", true},
		{100000, "HUF", 2, "1000", true},
		{100001, "HUF", 2, "", false},
		{300, "TWD", 2, "3", true},
	} {
		v, err := format(tc.a, tc.cur, tc.dec)
		if (err == nil) != tc.ok || v != tc.value {
			t.Errorf("format(%d, %s) = %q, %v", tc.a, tc.cur, v, err)
			continue
		}
		if !tc.ok {
			continue
		}
		back, err := parse(amount{Currency: tc.cur, Value: v})
		if err != nil || back != tc.a {
			t.Errorf("parse(%q %s) = %d, %v; want %d", v, tc.cur, back, err, tc.a)
		}
	}
	for _, bad := range []amount{
		{"USD", "1.234"}, {"USD", "1,000.00"}, {"USD", "+1"}, {"USD", ""}, {"USD", "1e3"}, {"US", "1"}, {"JPY", "1.5"},
	} {
		if _, err := parse(bad); !errors.Is(err, gateway.ErrInvalid) {
			t.Errorf("parse(%v) = %v", bad, err)
		}
	}
}

func TestUp(t *testing.T) {
	for _, tc := range []struct {
		href, want string
	}{
		{"https://api.paypal.com/v2/payments/captures/CAP1", "CAP1"},
		{"https://api.paypal.com/v2/payments/authorizations/AUTH1", ""},
		{"https://api.paypal.com/v2/payments/captures/CAP1/../x", ""},
		{"::", ""},
	} {
		if got := up([]link{{Rel: "up", Href: tc.href}}); got != tc.want {
			t.Errorf("up(%q) = %q, want %q", tc.href, got, tc.want)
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
	case err != nil && strings.Contains(err.Error(), "s3cret"):
		t.Fatalf("error leaks secret: %v", err)
	}
}

func dump(v any) string {
	b, _ := json.Marshal(v)
	return string(b)
}
