package resellerclub

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"net/url"
	"reflect"
	"strings"
	"testing"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/registrar"
)

const key = "s3cr3t-key"

var cfg = plugin.Config{"reseller_id": "4242", "api_key": key, "customer_id": "1001"}

// step is one expected request and its reply.
type step struct {
	method, path string
	want         url.Values // parameters that must be present; a nil slice means absent
	code         int        // HTTP status; 0 means 200
	reply        string
}

// serve starts a fake LogicBoxes API that expects exactly the given
// requests, in order.
func serve(t *testing.T, steps ...step) *Registrar {
	t.Helper()
	n := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if n >= len(steps) {
			t.Errorf("unexpected request %s %s", req.Method, req.URL.Path)
			http.Error(w, "no", http.StatusInternalServerError)
			return
		}
		s := steps[n]
		n++
		if req.Method != s.method || req.URL.Path != "/api/"+s.path {
			t.Errorf("request %s %s, want %s /api/%s", req.Method, req.URL.Path, s.method, s.path)
		}
		if err := req.ParseForm(); err != nil {
			t.Fatal(err)
		}
		params := req.URL.Query()
		if s.method == http.MethodPost {
			if req.URL.RawQuery != "" {
				t.Errorf("%s: POST carries a query string", s.path)
			}
			params = req.PostForm
		}
		auth := url.Values{"auth-userid": {"4242"}, "api-key": {key}}
		for _, want := range []url.Values{auth, s.want} {
			for k, v := range want {
				if got := params[k]; !reflect.DeepEqual(got, v) {
					t.Errorf("%s: %s = %q, want %q", s.path, k, got, v)
				}
			}
		}
		w.Header().Set("Content-Type", "application/json")
		if s.code != 0 {
			w.WriteHeader(s.code)
		}
		w.Write([]byte(s.reply))
	}))
	t.Cleanup(func() {
		srv.Close()
		if n != len(steps) {
			t.Errorf("%d requests, want %d", n, len(steps))
		}
	})
	r := New()
	r.base = srv.URL + "/api/"
	return r
}

var registrant = registrar.Contact{
	FirstName: "Ada", LastName: "Lovelace", Email: "ada@example.org", Phone: "+44.2071234567",
	Address1: "12 St James's Square", City: "London", State: "London", Postcode: "SW1Y 4JH", Country: "GB",
}

var addContact = step{http.MethodPost, "contacts/add.json", url.Values{
	"name": {"Ada Lovelace"}, "company": {"N/A"}, "email": {"ada@example.org"},
	"address-line-1": {"12 St James's Square"}, "address-line-2": nil,
	"city": {"London"}, "state": {"London"}, "country": {"GB"}, "zipcode": {"SW1Y 4JH"},
	"phone-cc": {"44"}, "phone": {"2071234567"}, "customer-id": {"1001"}, "type": {"Contact"},
}, 0, `58471234`}

const detailsReply = `{
  "orderid": "62000001", "description": "example.com", "domainname": "example.com",
  "currentstatus": "Active", "orderstatus": ["transferlock"], "domainstatus": [],
  "creationtime": "1583020800", "endtime": "1803895200",
  "ns1": "NS1.EXAMPLE.NET", "ns2": "ns2.example.net", "noOfNameServers": "2",
  "domsecret": "Xy9&k#2", "isprivacyprotected": "false", "privacyprotectedallowed": "true",
  "customerid": "1001", "registrantcontactid": "58471234",
  "registrantcontact": {"name": "Ada Lovelace", "emailaddr": "ada@example.org"}
}`

func action(status, desc string) string {
	return `{"actiontypedesc":"Registration of example.com for 2 years","entityid":"62000001",` +
		`"actionstatus":"` + status + `","status":"` + status + `","eaqid":"472148562",` +
		`"description":"example.com","actiontype":"AddNewDomain","actionstatusdesc":"` + desc + `"}`
}

func TestOperations(t *testing.T) {
	ctx := context.Background()
	domain := registrar.Domain{
		Name: "example.com", Years: 2, IDProtection: true,
		Nameservers: []string{"ns1.example.net", "ns2.example.net"},
		Registrant:  registrant, EPPCode: "a&b=c+d",
	}
	contacts := url.Values{
		"customer-id": {"1001"}, "reg-contact-id": {"58471234"}, "admin-contact-id": {"58471234"},
		"tech-contact-id": {"58471234"}, "billing-contact-id": {"58471234"},
		"invoice-option": {"NoInvoice"}, "purchase-privacy": {"true"}, "protect-privacy": {"true"},
		"auto-renew": {"false"},
	}
	with := func(v url.Values) url.Values {
		for k, x := range contacts {
			v[k] = x
		}
		return v
	}
	orderID := step{http.MethodGet, "domains/orderid.json", url.Values{"domain-name": {"example.com"}}, 0, `62000001`}
	tests := []struct {
		name  string
		steps []step
		run   func(*Registrar) error
	}{
		{
			name: "register",
			steps: []step{addContact, {http.MethodPost, "domains/register.json", with(url.Values{
				"domain-name": {"example.com"}, "years": {"2"},
				"ns": {"ns1.example.net", "ns2.example.net"},
			}), 0, action("Success", "Domain registration completed Successfully")}},
			run: func(r *Registrar) error { return r.Register(ctx, cfg, domain) },
		},
		{
			name: "transfer",
			steps: []step{addContact, {http.MethodPost, "domains/transfer.json", with(url.Values{
				"domain-name": {"example.com"}, "auth-code": {"a&b=c+d"}, "years": nil,
				"ns": {"ns1.example.net", "ns2.example.net"},
			}), 0, action("PendingExecution", "Transfer request sent")}},
			run: func(r *Registrar) error { return r.Transfer(ctx, cfg, domain) },
		},
		{
			name: "renew",
			steps: []step{
				{http.MethodGet, "domains/details-by-name.json", url.Values{"domain-name": {"example.com"}, "options": {"All"}}, 0, detailsReply},
				{http.MethodPost, "domains/renew.json", url.Values{
					"order-id": {"62000001"}, "years": {"3"}, "exp-date": {"1803895200"}, "invoice-option": {"NoInvoice"},
				}, 0, action("Success", "Domain renewed Successfully")},
			},
			run: func(r *Registrar) error { return r.Renew(ctx, cfg, "example.com", 3) },
		},
		{
			name: "nameservers",
			steps: []step{orderID, {http.MethodPost, "domains/modify-ns.json", url.Values{
				"order-id": {"62000001"}, "ns": {"a.ns.example", "b.ns.example"},
			}, 0, action("Success", "Modification Completed Successfully")}},
			run: func(r *Registrar) error {
				return r.SetNameservers(ctx, cfg, "example.com", []string{"a.ns.example", "b.ns.example"})
			},
		},
		{
			name: "lock",
			steps: []step{orderID, {http.MethodPost, "domains/enable-theft-protection.json",
				url.Values{"order-id": {"62000001"}}, 0, action("Success", "Theft Protection Enabled")}},
			run: func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", true) },
		},
		{
			name: "unlock",
			steps: []step{orderID, {http.MethodPost, "domains/disable-theft-protection.json",
				url.Values{"order-id": {"62000001"}}, 0, action("Success", "Theft Protection Disabled")}},
			run: func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", false) },
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if err := tt.run(serve(t, tt.steps...)); err != nil {
				t.Fatal(err)
			}
		})
	}
}

func TestErrors(t *testing.T) {
	ctx := context.Background()
	domain := registrar.Domain{
		Name: "example.com", Years: 1, Nameservers: []string{"ns1.example.net"}, Registrant: registrant,
	}
	tests := []struct {
		name  string
		steps []step
		run   func(*Registrar) error
		want  string
	}{
		{
			name: "error with message",
			steps: []step{{http.MethodGet, "domains/orderid.json", nil, http.StatusInternalServerError,
				`{"status":"ERROR","message":"Website doesn't exist for example.com"}`}},
			run:  func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", true) },
			want: "resellerclub: domains/orderid.json example.com: Website doesn't exist for example.com",
		},
		{
			name: "error with error",
			steps: []step{{http.MethodGet, "domains/details-by-name.json", nil, 0,
				`{"status":"error","error":"Invalid auth-userid or api-key"}`}},
			run:  func(r *Registrar) error { _, err := r.Info(ctx, cfg, "example.com"); return err },
			want: "Invalid auth-userid or api-key",
		},
		{
			name:  "contact refused",
			steps: []step{{http.MethodPost, "contacts/add.json", nil, 500, `{"status":"ERROR","message":"Invalid zipcode"}`}},
			run:   func(r *Registrar) error { return r.Register(ctx, cfg, domain) },
			want:  "contacts/add.json example.com: Invalid zipcode",
		},
		{
			name: "action failed",
			steps: []step{addContact, {http.MethodPost, "domains/register.json", nil, 0,
				action("Failed", "Domain is not available for registration")}},
			run:  func(r *Registrar) error { return r.Register(ctx, cfg, domain) },
			want: "domains/register.json example.com: Domain is not available for registration",
		},
		{
			name:  "server error without json",
			steps: []step{{http.MethodGet, "domains/orderid.json", nil, http.StatusBadGateway, `<html>Bad Gateway</html>`}},
			run:   func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", true) },
			want:  "HTTP status 502",
		},
		{
			name:  "order id not a number",
			steps: []step{{http.MethodGet, "domains/orderid.json", nil, 0, `"abc"`}},
			run:   func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", true) },
			want:  "is not an order id",
		},
		{
			name:  "no auth code",
			steps: []step{{http.MethodGet, "domains/details-by-name.json", nil, 0, `{"orderid":"1","endtime":"2"}`}},
			run:   func(r *Registrar) error { _, err := r.EPPCode(ctx, cfg, "example.com"); return err },
			want:  "no auth code",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.run(serve(t, tt.steps...))
			if err == nil || !strings.Contains(err.Error(), tt.want) {
				t.Fatalf("err = %v, want %q", err, tt.want)
			}
			if strings.Contains(err.Error(), key) {
				t.Fatalf("error leaks the API key: %v", err)
			}
		})
	}
}

func TestCheck(t *testing.T) {
	r := serve(t,
		step{http.MethodGet, "domains/available.json", url.Values{"domain-name": {"example"}, "tlds": {"com", "co.uk", "net"}}, 0,
			`{"example.com":{"classkey":"domcno","status":"available"},` +
				`"example.co.uk":{"classkey":"thirdleveldotuk","status":"regthroughothers"},` +
				`"example.net":{"classkey":"dotnet","status":"unknown"}}`},
		step{http.MethodGet, "domains/available.json", url.Values{"domain-name": {"other"}, "tlds": {"io"}}, 0,
			`{"other.io":{"classkey":"dotio","status":"available"}}`},
	)
	got, err := r.Check(context.Background(), cfg, []string{"example.com", "example.co.uk", "other.io", "example.net", "example.com"})
	if err != nil {
		t.Fatal(err)
	}
	want := []registrar.Availability{
		{Name: "example.com", Available: true},
		{Name: "example.co.uk"},
		{Name: "other.io", Available: true},
		{Name: "example.net"},
		{Name: "example.com", Available: true},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}
}

func TestInfo(t *testing.T) {
	r := serve(t, step{http.MethodGet, "domains/details-by-name.json",
		url.Values{"domain-name": {"example.com"}, "options": {"All"}}, 0, detailsReply})
	got, err := r.Info(context.Background(), cfg, "example.com")
	if err != nil {
		t.Fatal(err)
	}
	want := registrar.Info{
		Expires:     date.MustParse("2027-03-01"),
		Status:      "active",
		Nameservers: []string{"ns1.example.net", "ns2.example.net"},
		Locked:      true,
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}
}

func TestInfoNumbersAndUnlocked(t *testing.T) {
	r := serve(t, step{http.MethodGet, "domains/details-by-name.json", nil, 0,
		`{"orderid":62000001,"endtime":1803895200,"currentstatus":"Pending Delete Restorable","orderstatus":[],"ns1":"ns1.example.net"}`})
	got, err := r.Info(context.Background(), cfg, "example.com")
	if err != nil {
		t.Fatal(err)
	}
	if got.Status != "pending_delete_restorable" || got.Locked || got.Expires != date.MustParse("2027-03-01") {
		t.Fatalf("got %+v", got)
	}
}

func TestEPPCode(t *testing.T) {
	r := serve(t, step{http.MethodGet, "domains/details-by-name.json", nil, 0, detailsReply})
	code, err := r.EPPCode(context.Background(), cfg, "example.com")
	if err != nil || code != "Xy9&k#2" {
		t.Fatalf("got %q, %v", code, err)
	}
}

func TestRejectsBeforeCalling(t *testing.T) {
	ctx := context.Background()
	r := New()
	r.base = "http://127.0.0.1:1/api/" // unreachable: nothing must be sent
	ns := []string{"ns1.example.net"}
	badPhone := registrant
	badPhone.Phone = "02071234567"
	noCustomer := plugin.Config{"reseller_id": "4242", "api_key": key}
	errs := []error{
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com&api-key=x", Years: 1, Nameservers: ns, Registrant: registrant}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Registrant: registrant}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 0, Nameservers: ns, Registrant: registrant}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Nameservers: ns, Registrant: badPhone}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Nameservers: ns}),
		r.Register(ctx, noCustomer, registrar.Domain{Name: "example.com", Years: 1, Nameservers: ns, Registrant: registrant}),
		r.Transfer(ctx, cfg, registrar.Domain{Name: "example.com", Registrant: registrant}),
		r.Renew(ctx, cfg, "example.com", 0),
		r.SetNameservers(ctx, cfg, "example.com", nil),
		r.SetNameservers(ctx, cfg, "example.com", []string{"ns1.example.net", "bad"}),
		r.SetLock(ctx, cfg, "EXAMPLE.com", true),
		r.SetLock(ctx, plugin.Config{}, "example.com", true),
	}
	for i, err := range errs {
		if err == nil || strings.Contains(err.Error(), "connect") {
			t.Errorf("case %d: err = %v, want a validation error", i, err)
		}
	}
	if _, err := r.Check(ctx, cfg, []string{"example.com", "a..b"}); err == nil {
		t.Error("Check accepted an invalid name")
	}
}

func TestTransportErrorHidesKey(t *testing.T) {
	r := New()
	r.base = "http://127.0.0.1:1/api/"
	err := r.SetLock(context.Background(), cfg, "example.com", true)
	if err == nil || strings.Contains(err.Error(), key) {
		t.Fatalf("err = %v", err)
	}
}

func TestSandbox(t *testing.T) {
	r := New()
	var hosts []string
	r.client.Transport = roundTrip(func(req *http.Request) (*http.Response, error) {
		hosts = append(hosts, req.URL.Host)
		return nil, errors.New("offline")
	})
	sandbox := plugin.Config{"sandbox": "true"}
	for k, v := range cfg {
		sandbox[k] = v
	}
	r.SetLock(context.Background(), cfg, "example.com", true)
	r.SetLock(context.Background(), sandbox, "example.com", true)
	if want := []string{"httpapi.com", "test.httpapi.com"}; !reflect.DeepEqual(hosts, want) {
		t.Fatalf("hosts = %v, want %v", hosts, want)
	}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
