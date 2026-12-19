// Package resellerclub is the registrar integration for ResellerClub and
// the other LogicBoxes-based resellers, through the HTTP API at
// https://httpapi.com/api/ (https://test.httpapi.com/api/ for the demo
// environment).
//
// Every request carries auth-userid (the reseller id) and api-key. Reads are
// GETs with a query string; writes are POSTs with a form body, which keeps
// the key out of the URL for the requests that matter most. A failure comes
// back as a JSON object {"status": "ERROR", "message": "..."}, often with
// an HTTP 500, and some actions report {"actionstatus": "Failed", ...}.
//
// LogicBoxes orders belong to a customer and name contacts by id. This
// package does not mirror the system's clients as LogicBoxes customers:
// every domain is ordered under one configured customer (usually a customer
// account the reseller creates for itself), and each registration or
// transfer creates a fresh contact under that customer from the domain's
// registrant, which it then uses for all four roles. Contacts are created
// with type "Contact", which serves the generic TLDs; ccTLDs that need
// their own contact type or extra attributes are not handled.
package resellerclub

import (
	"bytes"
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/registrar"
)

const (
	liveBase    = "https://httpapi.com/api/"
	sandboxBase = "https://test.httpapi.com/api/"

	maxNameservers = 13
	maxBody        = 4 << 20
)

// Registrar talks to the LogicBoxes HTTP API. Create one with New.
type Registrar struct {
	client *http.Client
	base   string // overrides the endpoint; set only by tests
}

var _ registrar.Registrar = (*Registrar)(nil)

// New returns a Registrar whose requests time out after 60 seconds.
func New() *Registrar {
	return &Registrar{client: &http.Client{Timeout: 60 * time.Second}}
}

// Name returns "resellerclub".
func (*Registrar) Name() string { return "resellerclub" }

// Label returns the human-readable name.
func (*Registrar) Label() string { return "ResellerClub (LogicBoxes)" }

// Fields describes the configuration.
func (*Registrar) Fields() []plugin.Field {
	return []plugin.Field{
		{Key: "reseller_id", Label: "Reseller ID", Kind: plugin.Text, Required: true,
			Description: "Sent as auth-userid."},
		{Key: "api_key", Label: "API key", Kind: plugin.Password, Required: true,
			Description: "Under Settings > API. Whitelist this server's IP address there too."},
		{Key: "customer_id", Label: "Customer ID", Kind: plugin.Text, Required: true,
			Description: "The customer every domain is ordered under; contacts are created beneath it."},
		{Key: "sandbox", Label: "Use the demo environment", Kind: plugin.Bool,
			Description: "Send requests to test.httpapi.com, which needs a demo reseller account."},
	}
}

// Check asks for the availability of names, answering in the same order.
// It sends one request per distinct second-level label, asking for all of
// that label's TLDs at once. Only the status "available" counts as
// available; "unknown" (the registry did not answer) does not. The API
// does not flag premium names here, so Premium is always false.
func (r *Registrar) Check(ctx context.Context, cfg plugin.Config, names []string) ([]registrar.Availability, error) {
	const path = "domains/available.json"
	tlds := map[string][]string{} // sld -> tlds
	var slds []string
	for _, n := range names {
		sld, tld, err := registrar.Split(n)
		if err != nil {
			return nil, fail(path, "", err)
		}
		if _, ok := tlds[sld]; !ok {
			slds = append(slds, sld)
		}
		if !slices.Contains(tlds[sld], tld) {
			tlds[sld] = append(tlds[sld], tld)
		}
	}
	found := map[string]string{} // name -> status
	for _, sld := range slds {
		var res map[string]struct {
			Status string `json:"status"`
		}
		v := url.Values{"domain-name": {sld}, "tlds": tlds[sld]}
		if err := r.call(ctx, cfg, http.MethodGet, path, sld, v, &res); err != nil {
			return nil, err
		}
		for n, s := range res {
			found[strings.ToLower(n)] = s.Status
		}
	}
	out := make([]registrar.Availability, len(names))
	for i, n := range names {
		out[i] = registrar.Availability{Name: n, Available: found[n] == "available"}
	}
	return out, nil
}

// Register registers d.Name for d.Years, invoicing nothing (the reseller's
// balance pays) and with auto-renewal off: renewals are this system's
// decision. LogicBoxes requires at least one nameserver.
func (r *Registrar) Register(ctx context.Context, cfg plugin.Config, d registrar.Domain) error {
	const path = "domains/register.json"
	if d.Years < 1 || d.Years > 10 {
		return fail(path, d.Name, fmt.Errorf("cannot register for %d years", d.Years))
	}
	if len(d.Nameservers) == 0 {
		return fail(path, d.Name, errors.New("no nameservers given"))
	}
	v, err := r.order(ctx, cfg, path, d)
	if err != nil {
		return err
	}
	v.Set("years", strconv.Itoa(d.Years))
	return r.act(ctx, cfg, path, d.Name, v)
}

// Transfer requests a transfer in of d.Name using d.EPPCode. The registry
// adds its one-year extension; d.Years is not sent.
func (r *Registrar) Transfer(ctx context.Context, cfg plugin.Config, d registrar.Domain) error {
	const path = "domains/transfer.json"
	if d.EPPCode == "" {
		return fail(path, d.Name, errors.New("no auth code"))
	}
	v, err := r.order(ctx, cfg, path, d)
	if err != nil {
		return err
	}
	v.Set("auth-code", d.EPPCode)
	return r.act(ctx, cfg, path, d.Name, v)
}

// order checks d, creates its contact and returns the parameters that
// registration and transfer share.
func (r *Registrar) order(ctx context.Context, cfg plugin.Config, path string, d registrar.Domain) (url.Values, error) {
	if err := registrar.CheckName(d.Name); err != nil {
		return nil, fail(path, d.Name, err)
	}
	if len(d.Nameservers) > maxNameservers {
		return nil, fail(path, d.Name, fmt.Errorf("%d nameservers given, at most %d allowed", len(d.Nameservers), maxNameservers))
	}
	for _, h := range d.Nameservers {
		if err := registrar.CheckName(h); err != nil {
			return nil, fail(path, d.Name, err)
		}
	}
	customer := cfg["customer_id"]
	if !numeric(customer) {
		return nil, fail(path, d.Name, errors.New("customer_id is not configured"))
	}
	contact, err := r.addContact(ctx, cfg, customer, d.Name, d.Registrant)
	if err != nil {
		return nil, err
	}
	privacy := strconv.FormatBool(d.IDProtection)
	v := url.Values{
		"domain-name":        {d.Name},
		"customer-id":        {customer},
		"reg-contact-id":     {contact},
		"admin-contact-id":   {contact},
		"tech-contact-id":    {contact},
		"billing-contact-id": {contact},
		"invoice-option":     {"NoInvoice"},
		"purchase-privacy":   {privacy},
		"protect-privacy":    {privacy},
		"auto-renew":         {"false"},
	}
	if len(d.Nameservers) > 0 {
		v["ns"] = slices.Clone(d.Nameservers)
	}
	return v, nil
}

// phone matches the +CC.NUMBER form contacts must be given in.
var phone = regexp.MustCompile(`^\+([0-9]{1,3})\.([0-9]{4,14})$`)

// addContact creates c under customer and returns the new contact's id.
func (r *Registrar) addContact(ctx context.Context, cfg plugin.Config, customer, domain string, c registrar.Contact) (string, error) {
	const path = "contacts/add.json"
	name := strings.TrimSpace(c.FirstName + " " + c.LastName)
	required := []struct{ what, val string }{
		{"name", name}, {"email", c.Email}, {"address", c.Address1}, {"city", c.City},
		{"postcode", c.Postcode}, {"country", c.Country}, {"phone", c.Phone},
	}
	for _, f := range required {
		if strings.TrimSpace(f.val) == "" {
			return "", fail(path, domain, fmt.Errorf("registrant %s is required", f.what))
		}
	}
	m := phone.FindStringSubmatch(c.Phone)
	if m == nil {
		return "", fail(path, domain, fmt.Errorf("registrant phone %q is not in +CC.NUMBER form", c.Phone))
	}
	v := url.Values{
		"name":           {name},
		"company":        {cmp.Or(strings.TrimSpace(c.Company), "N/A")},
		"email":          {c.Email},
		"address-line-1": {c.Address1},
		"city":           {c.City},
		"country":        {c.Country},
		"zipcode":        {c.Postcode},
		"phone-cc":       {m[1]},
		"phone":          {m[2]},
		"customer-id":    {customer},
		"type":           {"Contact"},
	}
	if c.Address2 != "" {
		v.Set("address-line-2", c.Address2)
	}
	if c.State != "" {
		v.Set("state", c.State)
	}
	var id text
	if err := r.call(ctx, cfg, http.MethodPost, path, domain, v, &id); err != nil {
		return "", err
	}
	if !numeric(string(id)) {
		return "", fail(path, domain, fmt.Errorf("reply %q is not a contact id", id))
	}
	return string(id), nil
}

// Renew renews name for years. LogicBoxes wants the order id and the
// current expiry time, as a guard against renewing twice, so Renew reads
// the domain's details first.
func (r *Registrar) Renew(ctx context.Context, cfg plugin.Config, name string, years int) error {
	const path = "domains/renew.json"
	if years < 1 || years > 10 {
		return fail(path, name, fmt.Errorf("cannot renew for %d years", years))
	}
	d, err := r.details(ctx, cfg, name)
	if err != nil {
		return err
	}
	if !numeric(string(d.OrderID)) || !numeric(string(d.EndTime)) {
		return fail(path, name, errors.New("details carry no order id or expiry time"))
	}
	v := url.Values{
		"order-id":       {string(d.OrderID)},
		"years":          {strconv.Itoa(years)},
		"exp-date":       {string(d.EndTime)},
		"invoice-option": {"NoInvoice"},
	}
	return r.act(ctx, cfg, path, name, v)
}

// Info reads name's expiry date, status, nameservers and theft protection
// (LogicBoxes' name for the registrar lock).
func (r *Registrar) Info(ctx context.Context, cfg plugin.Config, name string) (registrar.Info, error) {
	d, err := r.details(ctx, cfg, name)
	if err != nil {
		return registrar.Info{}, err
	}
	end, err := strconv.ParseInt(string(d.EndTime), 10, 64)
	if err != nil {
		return registrar.Info{}, fail(detailsPath, name, fmt.Errorf("expiry time %q is not a Unix time", d.EndTime))
	}
	return registrar.Info{
		Expires:     date.Of(time.Unix(end, 0).UTC()),
		Status:      status(d.CurrentStatus),
		Nameservers: d.Nameservers,
		Locked:      slices.Contains(d.OrderStatus, "transferlock"),
	}, nil
}

// SetNameservers replaces name's nameservers with ns (1 to 13 hosts).
func (r *Registrar) SetNameservers(ctx context.Context, cfg plugin.Config, name string, ns []string) error {
	const path = "domains/modify-ns.json"
	if len(ns) == 0 || len(ns) > maxNameservers {
		return fail(path, name, fmt.Errorf("%d nameservers given, want 1 to %d", len(ns), maxNameservers))
	}
	for _, h := range ns {
		if err := registrar.CheckName(h); err != nil {
			return fail(path, name, err)
		}
	}
	id, err := r.orderID(ctx, cfg, name)
	if err != nil {
		return err
	}
	return r.act(ctx, cfg, path, name, url.Values{"order-id": {id}, "ns": slices.Clone(ns)})
}

// EPPCode returns name's auth code ("domsecret") from its details.
func (r *Registrar) EPPCode(ctx context.Context, cfg plugin.Config, name string) (string, error) {
	d, err := r.details(ctx, cfg, name)
	if err != nil {
		return "", err
	}
	if d.DomSecret == "" {
		return "", fail(detailsPath, name, errors.New("details carry no auth code"))
	}
	return d.DomSecret, nil
}

// SetLock enables or disables name's theft protection, LogicBoxes' name for
// the registrar transfer lock.
func (r *Registrar) SetLock(ctx context.Context, cfg plugin.Config, name string, locked bool) error {
	path := "domains/disable-theft-protection.json"
	if locked {
		path = "domains/enable-theft-protection.json"
	}
	id, err := r.orderID(ctx, cfg, name)
	if err != nil {
		return err
	}
	return r.act(ctx, cfg, path, name, url.Values{"order-id": {id}})
}

// orderID looks up the order id of name.
func (r *Registrar) orderID(ctx context.Context, cfg plugin.Config, name string) (string, error) {
	const path = "domains/orderid.json"
	if err := registrar.CheckName(name); err != nil {
		return "", fail(path, name, err)
	}
	var id text
	if err := r.call(ctx, cfg, http.MethodGet, path, name, url.Values{"domain-name": {name}}, &id); err != nil {
		return "", err
	}
	if !numeric(string(id)) {
		return "", fail(path, name, fmt.Errorf("reply %q is not an order id", id))
	}
	return string(id), nil
}

const detailsPath = "domains/details-by-name.json"

// domainDetails is the part of a domain's details this package reads.
type domainDetails struct {
	OrderID       text     `json:"orderid"`
	EndTime       text     `json:"endtime"`
	CurrentStatus string   `json:"currentstatus"`
	OrderStatus   list     `json:"orderstatus"`
	DomSecret     string   `json:"domsecret"`
	Nameservers   []string `json:"-"` // from ns1, ns2, ...
}

// details reads all of name's details.
func (r *Registrar) details(ctx context.Context, cfg plugin.Config, name string) (domainDetails, error) {
	if err := registrar.CheckName(name); err != nil {
		return domainDetails{}, fail(detailsPath, name, err)
	}
	var body json.RawMessage
	v := url.Values{"domain-name": {name}, "options": {"All"}}
	if err := r.call(ctx, cfg, http.MethodGet, detailsPath, name, v, &body); err != nil {
		return domainDetails{}, err
	}
	var d domainDetails
	var raw map[string]json.RawMessage
	if err := cmp.Or(json.Unmarshal(body, &d), json.Unmarshal(body, &raw)); err != nil {
		return domainDetails{}, fail(detailsPath, name, fmt.Errorf("decoding reply: %w", err))
	}
	for i := 1; i <= maxNameservers; i++ {
		var ns string
		if json.Unmarshal(raw["ns"+strconv.Itoa(i)], &ns) == nil && ns != "" {
			d.Nameservers = append(d.Nameservers, strings.ToLower(ns))
		}
	}
	return d, nil
}

// act POSTs an action (register, renew, modify-ns, ...) and checks its
// outcome.
func (r *Registrar) act(ctx context.Context, cfg plugin.Config, path, subject string, v url.Values) error {
	var res struct {
		Status     string `json:"status"`
		Action     string `json:"actionstatus"`
		ActionDesc string `json:"actionstatusdesc"`
	}
	if err := r.call(ctx, cfg, http.MethodPost, path, subject, v, &res); err != nil {
		return err
	}
	if strings.EqualFold(res.Action, "failed") || strings.EqualFold(res.Status, "failed") {
		return fail(path, subject, errors.New(cmp.Or(res.ActionDesc, "the action failed")))
	}
	return nil
}

// call sends a request to path about subject (a domain, for error
// messages) and decodes the JSON reply into out.
func (r *Registrar) call(ctx context.Context, cfg plugin.Config, method, path, subject string, v url.Values, out any) error {
	id, key := cfg["reseller_id"], cfg["api_key"]
	if id == "" || key == "" {
		return fail(path, subject, errors.New("reseller_id and api_key must be configured"))
	}
	base := liveBase
	switch {
	case r.base != "":
		base = r.base
	case cfg.Bool("sandbox"):
		base = sandboxBase
	}
	v.Set("auth-userid", id)
	v.Set("api-key", key)
	var req *http.Request
	var err error
	if method == http.MethodGet {
		req, err = http.NewRequestWithContext(ctx, method, base+path+"?"+v.Encode(), nil)
	} else {
		req, err = http.NewRequestWithContext(ctx, method, base+path, strings.NewReader(v.Encode()))
		if req != nil {
			req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		}
	}
	if err != nil {
		return fail(path, subject, errors.New("building request failed"))
	}
	resp, err := r.client.Do(req)
	if err != nil {
		// A *url.Error quotes the URL, and a GET's URL holds the API key.
		if ue, ok := errors.AsType[*url.Error](err); ok {
			err = ue.Err
		}
		return fail(path, subject, err)
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	if err != nil {
		return fail(path, subject, fmt.Errorf("reading reply: %w", err))
	}
	if msg, ok := apiError(body); ok {
		return fail(path, subject, errors.New(msg))
	}
	if resp.StatusCode != http.StatusOK {
		return fail(path, subject, fmt.Errorf("HTTP status %s", resp.Status))
	}
	if err := json.Unmarshal(body, out); err != nil {
		return fail(path, subject, fmt.Errorf("decoding reply: %w", err))
	}
	return nil
}

// apiError reports the message of an error reply. LogicBoxes words these
// as {"status":"ERROR","message":"..."} or {"status":"error","error":"..."}.
func apiError(body []byte) (string, bool) {
	if !bytes.HasPrefix(bytes.TrimSpace(body), []byte("{")) {
		return "", false
	}
	var e struct {
		Status  string `json:"status"`
		Message string `json:"message"`
		Error   string `json:"error"`
	}
	if err := json.Unmarshal(body, &e); err != nil {
		var te *json.UnmarshalTypeError
		if !errors.As(err, &te) {
			return "", false // not JSON after all; the caller reports the reply as undecodable
		}
		// A field of unexpected type is left empty; the others are still
		// filled in and good enough to recognise an error reply.
	}
	if !strings.EqualFold(e.Status, "error") {
		return "", false
	}
	return cmp.Or(e.Message, e.Error, "unspecified error"), true
}

func fail(path, subject string, err error) error {
	if subject == "" {
		return fmt.Errorf("resellerclub: %s: %w", path, err)
	}
	return fmt.Errorf("resellerclub: %s %s: %w", path, subject, err)
}

// text is a JSON string or number, as text: LogicBoxes sends ids and
// times as either.
type text string

// UnmarshalJSON implements json.Unmarshaler.
func (t *text) UnmarshalJSON(b []byte) error {
	if len(b) > 0 && b[0] == '"' {
		var s string
		err := json.Unmarshal(b, &s)
		*t = text(s)
		return err
	}
	var n json.Number
	if err := json.Unmarshal(b, &n); err != nil {
		return err
	}
	*t = text(n)
	return nil
}

// list is a JSON array of strings, or a single string taken as a list of
// one.
type list []string

// UnmarshalJSON implements json.Unmarshaler.
func (s *list) UnmarshalJSON(b []byte) error {
	if len(b) > 0 && b[0] == '"' {
		var one string
		err := json.Unmarshal(b, &one)
		*s = list{one}
		return err
	}
	return json.Unmarshal(b, (*[]string)(s))
}

// status maps LogicBoxes' currentstatus onto registrar.Info's vocabulary.
func status(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	return strings.ReplaceAll(s, " ", "_")
}

func numeric(s string) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return false
		}
	}
	return true
}
