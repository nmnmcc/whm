package namecheap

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

var cfg = plugin.Config{"api_user": "reseller", "api_key": key, "client_ip": "192.0.2.10"}

// step is one expected request, identified by its Command, and the reply.
type step struct {
	cmd   string
	want  url.Values // parameters that must be present; a nil slice means absent
	reply string
}

// serve starts a fake Namecheap that expects exactly the given requests.
func serve(t *testing.T, steps ...step) *Registrar {
	t.Helper()
	n := 0
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
		if n >= len(steps) {
			t.Errorf("unexpected request %d", n+1)
			http.Error(w, "no", http.StatusInternalServerError)
			return
		}
		s := steps[n]
		n++
		if req.Method != http.MethodPost || req.URL.RawQuery != "" {
			t.Errorf("%s %s: want a POST with no query string", req.Method, req.URL)
		}
		if err := req.ParseForm(); err != nil {
			t.Fatal(err)
		}
		global := url.Values{
			"ApiUser": {"reseller"}, "ApiKey": {key}, "UserName": {"reseller"},
			"ClientIp": {"192.0.2.10"}, "Command": {s.cmd},
		}
		for _, want := range []url.Values{global, s.want} {
			for k, v := range want {
				if got := req.PostForm[k]; !reflect.DeepEqual(got, v) {
					t.Errorf("%s: %s = %q, want %q", s.cmd, k, got, v)
				}
			}
		}
		w.Header().Set("Content-Type", "text/xml")
		w.Write([]byte(s.reply))
	}))
	t.Cleanup(func() {
		srv.Close()
		if n != len(steps) {
			t.Errorf("%d requests, want %d", n, len(steps))
		}
	})
	r := New()
	r.base = srv.URL + "/xml.response"
	return r
}

func ok(cmd, result string) string {
	return `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="OK" xmlns="http://api.namecheap.com/xml.response">
  <Errors />
  <Warnings />
  <RequestedCommand>` + cmd + `</RequestedCommand>
  <CommandResponse Type="` + cmd + `">` + result + `</CommandResponse>
  <Server>PHX01APIEXT01</Server>
  <GMTTimeDifference>--5:00</GMTTimeDifference>
  <ExecutionTime>0.512</ExecutionTime>
</ApiResponse>`
}

func failure(cmd string, errs ...string) string {
	return `<?xml version="1.0" encoding="utf-8"?>
<ApiResponse Status="ERROR" xmlns="http://api.namecheap.com/xml.response">
  <Errors>` + strings.Join(errs, "") + `</Errors>
  <Warnings />
  <RequestedCommand>` + cmd + `</RequestedCommand>
  <Server>PHX01APIEXT01</Server>
  <GMTTimeDifference>--5:00</GMTTimeDifference>
  <ExecutionTime>0.012</ExecutionTime>
</ApiResponse>`
}

var registrant = registrar.Contact{
	FirstName: "Ada", LastName: "Lovelace", Company: "Analytical Engines Ltd",
	Email: "ada@example.org", Phone: "+44.2071234567",
	Address1: "12 St James's Square", City: "London", State: "London", Postcode: "SW1Y 4JH", Country: "GB",
}

func TestOperations(t *testing.T) {
	ctx := context.Background()
	domain := registrar.Domain{
		Name: "example.co.uk", Years: 2, IDProtection: true,
		Nameservers: []string{"ns1.example.net", "ns2.example.net"},
		Registrant:  registrant, EPPCode: "a&b=c+d",
	}
	contact := url.Values{}
	for _, role := range []string{"Registrant", "Tech", "Admin", "AuxBilling"} {
		contact[role+"FirstName"] = []string{"Ada"}
		contact[role+"Phone"] = []string{"+44.2071234567"}
		contact[role+"OrganizationName"] = []string{"Analytical Engines Ltd"}
		contact[role+"StateProvince"] = []string{"London"}
		contact[role+"Address2"] = nil
	}
	merge := func(a, b url.Values) url.Values {
		for k, v := range b {
			a[k] = v
		}
		return a
	}
	tests := []struct {
		name  string
		steps []step
		run   func(*Registrar) error
	}{
		{
			name: "register",
			steps: []step{{"namecheap.domains.create", merge(url.Values{
				"DomainName": {"example.co.uk"}, "Years": {"2"},
				"Nameservers":       {"ns1.example.net,ns2.example.net"},
				"AddFreeWhoisguard": {"yes"}, "WGEnabled": {"yes"},
			}, contact), ok("namecheap.domains.create",
				`<DomainCreateResult Domain="example.co.uk" Registered="true" ChargedAmount="20.1600" DomainID="9007" OrderID="196074" TransactionID="380716" WhoisguardEnable="true" NonRealTimeDomain="false" />`)}},
			run: func(r *Registrar) error { return r.Register(ctx, cfg, domain) },
		},
		{
			name: "transfer",
			steps: []step{{"namecheap.domains.transfer.create", url.Values{
				"DomainName": {"example.co.uk"}, "Years": {"1"}, "EPPCode": {"a&b=c+d"},
				"AddFreeWhoisguard": {"yes"}, "WGEnable": {"yes"}, "RegistrantFirstName": nil,
			}, ok("namecheap.domains.transfer.create",
				`<DomainTransferCreateResult DomainName="example.co.uk" Transfer="true" TransferID="15" StatusID="-1" OrderID="1234" TransactionID="5678" ChargedAmount="9.98" />`)}},
			run: func(r *Registrar) error { return r.Transfer(ctx, cfg, domain) },
		},
		{
			name: "renew",
			steps: []step{{"namecheap.domains.renew", url.Values{"DomainName": {"example.co.uk"}, "Years": {"3"}},
				ok("namecheap.domains.renew",
					`<DomainRenewResult DomainName="example.co.uk" DomainID="151378" Renew="true" OrderID="23569" TransactionID="25080" ChargedAmount="30.0000"><DomainDetails><ExpiredDate>12/19/2029 00:00:00 AM</ExpiredDate><NumYears>0</NumYears></DomainDetails></DomainRenewResult>`)}},
			run: func(r *Registrar) error { return r.Renew(ctx, cfg, "example.co.uk", 3) },
		},
		{
			name: "nameservers",
			steps: []step{{"namecheap.domains.dns.setCustom", url.Values{
				"SLD": {"example"}, "TLD": {"co.uk"}, "Nameservers": {"a.ns.example,b.ns.example"},
			}, ok("namecheap.domains.dns.setCustom", `<DomainDNSSetCustomResult Domain="example.co.uk" Updated="true" />`)}},
			run: func(r *Registrar) error {
				return r.SetNameservers(ctx, cfg, "example.co.uk", []string{"a.ns.example", "b.ns.example"})
			},
		},
		{
			name: "lock",
			steps: []step{{"namecheap.domains.setRegistrarLock", url.Values{"DomainName": {"example.co.uk"}, "LockAction": {"LOCK"}},
				ok("namecheap.domains.setRegistrarLock", `<DomainSetRegistrarLockResult Domain="example.co.uk" IsSuccess="true" />`)}},
			run: func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.co.uk", true) },
		},
		{
			name: "unlock",
			steps: []step{{"namecheap.domains.setRegistrarLock", url.Values{"DomainName": {"example.co.uk"}, "LockAction": {"UNLOCK"}},
				ok("namecheap.domains.setRegistrarLock", `<DomainSetRegistrarLockResult Domain="example.co.uk" IsSuccess="true" />`)}},
			run: func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.co.uk", false) },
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
	tests := []struct {
		name string
		step step
		run  func(*Registrar) error
		want string
	}{
		{
			name: "api error",
			step: step{"namecheap.domains.renew", nil, failure("namecheap.domains.renew",
				`<Error Number="2033409">Possible error with domain renewal</Error>`,
				`<Error Number="2528166">Order creation failed</Error>`)},
			run:  func(r *Registrar) error { return r.Renew(ctx, cfg, "example.com", 1) },
			want: "namecheap: namecheap.domains.renew example.com: Possible error with domain renewal (error 2033409); Order creation failed (error 2528166)",
		},
		{
			name: "not registered",
			step: step{"namecheap.domains.create", nil, ok("namecheap.domains.create",
				`<DomainCreateResult Domain="example.com" Registered="false" />`)},
			run: func(r *Registrar) error {
				return r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Registrant: registrant})
			},
			want: "did not confirm the registration",
		},
		{
			name: "transfer refused",
			step: step{"namecheap.domains.transfer.create", nil, ok("namecheap.domains.transfer.create",
				`<DomainTransferCreateResult DomainName="example.com" Transfer="false" StatusDescription="Domain is locked" />`)},
			run: func(r *Registrar) error {
				return r.Transfer(ctx, cfg, registrar.Domain{Name: "example.com", EPPCode: "x"})
			},
			want: "did not accept the transfer: Domain is locked",
		},
		{
			name: "lock not confirmed",
			step: step{"namecheap.domains.setRegistrarLock", nil, ok("namecheap.domains.setRegistrarLock",
				`<DomainSetRegistrarLockResult Domain="example.com" IsSuccess="false" />`)},
			run:  func(r *Registrar) error { return r.SetLock(ctx, cfg, "example.com", true) },
			want: "did not confirm",
		},
		{
			name: "not xml",
			step: step{"namecheap.domains.renew", nil, "Service Unavailable"},
			run:  func(r *Registrar) error { return r.Renew(ctx, cfg, "example.com", 1) },
			want: "decoding reply",
		},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			err := tt.run(serve(t, tt.step))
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
	r := serve(t, step{"namecheap.domains.check", url.Values{"DomainList": {"example.com,taken.net,fancy.io"}},
		ok("namecheap.domains.check",
			`<DomainCheckResult Domain="example.com" Available="true" ErrorNo="0" Description="" IsPremiumName="false" PremiumRegistrationPrice="0" PremiumRenewalPrice="0" PremiumRestorePrice="0" PremiumTransferPrice="0" IcannFee="0" EapFee="0.0" />`+
				`<DomainCheckResult Domain="taken.net" Available="false" ErrorNo="0" Description="" IsPremiumName="false" PremiumRegistrationPrice="0" />`+
				`<DomainCheckResult Domain="fancy.io" Available="true" ErrorNo="0" Description="" IsPremiumName="true" PremiumRegistrationPrice="1500.0000" />`)})
	got, err := r.Check(context.Background(), cfg, []string{"example.com", "taken.net", "fancy.io"})
	if err != nil {
		t.Fatal(err)
	}
	want := []registrar.Availability{
		{Name: "example.com", Available: true},
		{Name: "taken.net"},
		{Name: "fancy.io", Available: true, Premium: true},
	}
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("got %+v\nwant %+v", got, want)
	}
}

func TestInfo(t *testing.T) {
	r := serve(t,
		step{"namecheap.domains.getInfo", url.Values{"DomainName": {"example.com"}}, ok("namecheap.domains.getInfo",
			`<DomainGetInfoResult Status="Ok" ID="57582" DomainName="example.com" OwnerName="reseller" IsOwner="true" IsPremium="false">
  <DomainDetails><CreatedDate>03/01/2020</CreatedDate><ExpiredDate>03/01/2027</ExpiredDate><NumYears>0</NumYears></DomainDetails>
  <LockDetails />
  <Whoisguard Enabled="True"><ID>53536</ID><ExpiredDate>03/01/2027</ExpiredDate><EmailDetails WhoisGuardEmail="x@whoisguard.com" ForwardedTo="ada@example.org" LastAutoEmailChangeDate="" AutoEmailChangeFrequencyDays="3" /></Whoisguard>
  <PremiumDnsSubscription><UseAutoRenew>false</UseAutoRenew><SubscriptionId>-1</SubscriptionId><CreatedDate>0001-01-01T00:00:00</CreatedDate><ExpirationDate>0001-01-01T00:00:00</ExpirationDate><IsActive>false</IsActive></PremiumDnsSubscription>
  <DnsDetails ProviderType="CUSTOM" IsUsingOurDNS="false" HostCount="0" EmailType="" DynamicDNSStatus="false" IsFailover="false">
    <Nameserver>NS1.EXAMPLE.NET</Nameserver>
    <Nameserver>ns2.example.net</Nameserver>
  </DnsDetails>
  <Modificationrights All="true" />
</DomainGetInfoResult>`)},
		step{"namecheap.domains.getRegistrarLock", url.Values{"DomainName": {"example.com"}}, ok("namecheap.domains.getRegistrarLock",
			`<DomainGetRegistrarLockResult Domain="example.com" RegistrarLockStatus="true" />`)},
	)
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

func TestEPPCodeUnsupported(t *testing.T) {
	if _, err := New().EPPCode(context.Background(), cfg, "example.com"); !errors.Is(err, registrar.ErrNotSupported) {
		t.Fatalf("err = %v, want ErrNotSupported", err)
	}
}

func TestUserName(t *testing.T) {
	c := plugin.Config{"api_user": "api", "api_key": key, "client_ip": "2001:db8::1", "username": "customer"}
	r := New()
	var form url.Values
	r.client.Transport = roundTrip(func(req *http.Request) (*http.Response, error) {
		req.ParseForm()
		form = req.PostForm
		return nil, errors.New("offline")
	})
	r.Renew(context.Background(), c, "example.com", 1)
	if form.Get("ApiUser") != "api" || form.Get("UserName") != "customer" || form.Get("ClientIp") != "2001:db8::1" {
		t.Fatalf("form = %v", form)
	}
}

func TestRejectsBeforeCalling(t *testing.T) {
	ctx := context.Background()
	r := New()
	r.base = "http://127.0.0.1:1/xml.response" // unreachable: nothing must be sent
	noPhone := registrant
	noPhone.Phone = "020 7123 4567"
	noCity := registrant
	noCity.City = ""
	errs := []error{
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com&Command=x", Years: 1, Registrant: registrant}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 11, Registrant: registrant}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Registrant: noPhone}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Registrant: noCity}),
		r.Register(ctx, cfg, registrar.Domain{Name: "example.com", Years: 1, Registrant: registrant, Nameservers: []string{"ns1,ns2.x.com"}}),
		r.Transfer(ctx, cfg, registrar.Domain{Name: "example.com"}),
		r.SetNameservers(ctx, cfg, "example.com", nil),
		r.SetNameservers(ctx, cfg, "example.com", make([]string, 13)),
		r.Renew(ctx, plugin.Config{"api_user": "u", "api_key": key}, "example.com", 1),
		r.Renew(ctx, plugin.Config{"api_user": "u", "api_key": key, "client_ip": "localhost"}, "example.com", 1),
	}
	for i, err := range errs {
		if err == nil || strings.Contains(err.Error(), "connect") {
			t.Errorf("case %d: err = %v, want a validation error", i, err)
		}
	}
}

func TestTransportErrorHidesKey(t *testing.T) {
	r := New()
	r.base = "http://127.0.0.1:1/xml.response?ApiKey=" + key
	err := r.Renew(context.Background(), cfg, "example.com", 1)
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
	sandbox := plugin.Config{"sandbox": "1"}
	for k, v := range cfg {
		sandbox[k] = v
	}
	r.Renew(context.Background(), cfg, "example.com", 1)
	r.Renew(context.Background(), sandbox, "example.com", 1)
	if want := []string{"api.namecheap.com", "api.sandbox.namecheap.com"}; !reflect.DeepEqual(hosts, want) {
		t.Fatalf("hosts = %v, want %v", hosts, want)
	}
}

type roundTrip func(*http.Request) (*http.Response, error)

func (f roundTrip) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }
