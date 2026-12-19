// Package plesk provisions Plesk subscriptions through the XML API
// (XML-RPC over HTTPS at /enterprise/control/agent.php).
//
// One service is one Plesk customer owning one webspace (subscription):
// Create adds the customer, then the webspace on a service plan, and
// remembers both ids in Result.Data. Requests are built from typed structs
// with encoding/xml — never by pasting strings — and authenticate either
// with a secret key (KEY header, when Server.Username is empty) or with
// HTTP_AUTH_LOGIN/HTTP_AUTH_PASSWD headers.
//
// Plesk validates packets against its schema, which fixes the order of
// elements; the struct field order below follows it. Every operation
// answers with <result><status>ok|error</status>...; failures are returned
// as *Error with Plesk's code and text.
package plesk

import (
	"bytes"
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/internal/panel"
)

// DefaultPort is Plesk's TLS port.
const DefaultPort = 8443

// Keys in provision.Result.Data.
const (
	DataCustomerID = "customer_id"
	DataWebspaceID = "webspace_id"
)

// Webspace status codes.
const (
	statusActive    = "0"
	statusSuspended = "16" // disabled by administrator
)

// Names derived from a domain are at most 16 characters (system users).
const maxUsername = 16

// Module talks to Plesk. The zero value is usable; New is the usual way.
type Module struct {
	Client *http.Client
	// base overrides panel.BaseURL; tests point it at an httptest server.
	base func(provision.Server) (*url.URL, error)
}

var _ provision.Module = (*Module)(nil)

// New returns a module whose client times out after 60 seconds.
func New() *Module { return &Module{Client: panel.NewClient()} }

// Error is a failure reported by Plesk itself.
type Error struct {
	Op   string // e.g. "webspace add"
	Code int    // errcode
	Text string // errtext
}

// Error implements error.
func (e *Error) Error() string {
	return fmt.Sprintf("plesk: %s: %s (error %d)", e.Op, e.Text, e.Code)
}

// Name implements provision.Module.
func (*Module) Name() string { return "plesk" }

// Label implements provision.Module.
func (*Module) Label() string { return "Plesk" }

// ProductFields implements provision.Module.
func (*Module) ProductFields() []plugin.Field {
	return []plugin.Field{
		{Key: "plan", Label: "Service plan", Kind: plugin.Text, Required: true,
			Description: "Name of the Plesk service plan for the subscription."},
		{Key: "ip", Label: "IP address", Kind: plugin.Text,
			Description: "IP address to host the subscription on; defaults to the server's IP."},
	}
}

// Test implements provision.Module by fetching the server's general info.
func (m *Module) Test(ctx context.Context, s provision.Server) error {
	_, err := m.call(ctx, s, "server get", &packet{Server: &serverOps{Get: &serverGet{}}})
	return err
}

// Create implements provision.Module: a customer, then a webspace owned by
// it. If the webspace cannot be created the customer is deleted again.
// When a.Username is empty one is derived from the domain (see
// panel.Username); it is both the customer login and the FTP login.
func (m *Module) Create(ctx context.Context, a provision.Account) (provision.Result, error) {
	if !panel.ValidDomain(a.Domain) {
		return provision.Result{}, fmt.Errorf("plesk: create: invalid domain %q", a.Domain)
	}
	user := a.Username
	if user == "" {
		user = panel.Username(a.Domain, maxUsername)
	}
	if !panel.ValidUsername(user, maxUsername) {
		return provision.Result{}, fmt.Errorf("plesk: create: invalid username %q", user)
	}
	plan := panel.Param(a, "plan")
	if plan == "" {
		return provision.Result{}, errors.New("plesk: create: product has no service plan")
	}
	ip := a.Product["ip"]
	if ip == "" {
		ip = a.Server.IP
	}
	if ip == "" {
		return provision.Result{}, errors.New("plesk: create: no IP address in product or server")
	}

	name := strings.TrimSpace(a.Client.FirstName + " " + a.Client.LastName)
	if name == "" {
		name = a.Client.Company
	}
	if name == "" {
		name = user
	}
	cust, err := m.call(ctx, a.Server, "customer add", &packet{Customer: &customerOps{Add: &customerAdd{
		GenInfo: customerInfo{
			Company:  a.Client.Company,
			Name:     name,
			Login:    user,
			Password: a.Password,
			Email:    a.Client.Email,
			Country:  a.Client.Country,
		},
	}}})
	if err != nil {
		return provision.Result{}, err
	}
	if cust.ID == "" {
		return provision.Result{}, errors.New("plesk: customer add: no id in response")
	}

	ws, err := m.call(ctx, a.Server, "webspace add", &packet{Webspace: &webspaceOps{Add: &webspaceAdd{
		GenSetup: genSetup{Name: a.Domain, OwnerID: cust.ID, HType: "vrt_hst", IP: ip},
		Hosting: &hosting{VrtHst: vrtHst{
			Props: []property{{"ftp_login", user}, {"ftp_password", a.Password}},
			IP:    ip,
		}},
		PlanName: plan,
	}}})
	if err == nil && ws.ID == "" {
		err = errors.New("plesk: webspace add: no id in response")
	}
	if err != nil {
		if _, rerr := m.call(ctx, a.Server, "customer del", &packet{Customer: &customerOps{Del: &byFilter{filter{ID: cust.ID}}}}); rerr != nil {
			err = errors.Join(err, fmt.Errorf("plesk: rolling back customer %s: %w", cust.ID, rerr))
		}
		return provision.Result{}, err
	}
	return provision.Result{
		Username: user,
		Data:     map[string]string{DataCustomerID: cust.ID, DataWebspaceID: ws.ID},
	}, nil
}

// Suspend implements provision.Module by disabling the webspace. Plesk
// has no free-text reason, so reason is ignored.
func (m *Module) Suspend(ctx context.Context, a provision.Account, reason string) error {
	return m.setStatus(ctx, a, statusSuspended)
}

// Unsuspend implements provision.Module by re-enabling the webspace.
func (m *Module) Unsuspend(ctx context.Context, a provision.Account) error {
	return m.setStatus(ctx, a, statusActive)
}

// Terminate implements provision.Module: the webspace is deleted, then the
// customer Create made for it (if its id is known). The customer was
// created for this service alone, so nothing else is lost with it.
func (m *Module) Terminate(ctx context.Context, a provision.Account) error {
	f, err := webspaceFilter(a)
	if err != nil {
		return fmt.Errorf("plesk: webspace del: %w", err)
	}
	if _, err := m.call(ctx, a.Server, "webspace del", &packet{Webspace: &webspaceOps{Del: &byFilter{f}}}); err != nil {
		return err
	}
	id, err := customerID(a)
	if err != nil || id == "" {
		return err
	}
	_, err = m.call(ctx, a.Server, "customer del", &packet{Customer: &customerOps{Del: &byFilter{filter{ID: id}}}})
	return err
}

// ChangePackage implements provision.Module: the plan is looked up by name
// for its GUID, which switch-subscription requires.
func (m *Module) ChangePackage(ctx context.Context, a provision.Account) error {
	f, err := webspaceFilter(a)
	if err != nil {
		return fmt.Errorf("plesk: webspace switch-subscription: %w", err)
	}
	plan := panel.Param(a, "plan")
	if plan == "" {
		return errors.New("plesk: service-plan get: product has no service plan")
	}
	p, err := m.call(ctx, a.Server, "service-plan get", &packet{ServicePlan: &planOps{Get: &byFilter{filter{Name: plan}}}})
	if err != nil {
		return err
	}
	if p.GUID == "" {
		return errors.New("plesk: service-plan get: no guid in response")
	}
	_, err = m.call(ctx, a.Server, "webspace switch-subscription", &packet{Webspace: &webspaceOps{
		Switch: &switchSubscription{Filter: f, PlanGUID: p.GUID},
	}})
	return err
}

// ChangePassword implements provision.Module: the webspace's FTP password,
// then the customer's panel password (if the customer id is known).
func (m *Module) ChangePassword(ctx context.Context, a provision.Account) error {
	f, err := webspaceFilter(a)
	if err != nil {
		return fmt.Errorf("plesk: webspace set: %w", err)
	}
	if a.Password == "" {
		return errors.New("plesk: webspace set: empty password")
	}
	_, err = m.call(ctx, a.Server, "webspace set", &packet{Webspace: &webspaceOps{Set: &webspaceSet{
		Filter: f,
		Values: webspaceValues{Hosting: &hosting{VrtHst: vrtHst{Props: []property{{"ftp_password", a.Password}}}}},
	}}})
	if err != nil {
		return err
	}
	id, err := customerID(a)
	if err != nil || id == "" {
		return err
	}
	_, err = m.call(ctx, a.Server, "customer set", &packet{Customer: &customerOps{Set: &customerSet{
		Filter: filter{ID: id},
		Values: customerValues{GenInfo: customerInfo{Password: a.Password}},
	}}})
	return err
}

func (m *Module) setStatus(ctx context.Context, a provision.Account, status string) error {
	f, err := webspaceFilter(a)
	if err != nil {
		return fmt.Errorf("plesk: webspace set: %w", err)
	}
	_, err = m.call(ctx, a.Server, "webspace set", &packet{Webspace: &webspaceOps{Set: &webspaceSet{
		Filter: f,
		Values: webspaceValues{GenSetup: &genSetup{Status: status}},
	}}})
	return err
}

// webspaceFilter selects the service's webspace: by the id Create stored,
// or by domain name for subscriptions created outside this system.
func webspaceFilter(a provision.Account) (filter, error) {
	if id := a.Data[DataWebspaceID]; id != "" {
		if !isID(id) {
			return filter{}, fmt.Errorf("invalid webspace id %q", id)
		}
		return filter{ID: id}, nil
	}
	if !panel.ValidDomain(a.Domain) {
		return filter{}, fmt.Errorf("invalid domain %q", a.Domain)
	}
	return filter{Name: a.Domain}, nil
}

// customerID returns the stored customer id, "" if there is none.
func customerID(a provision.Account) (string, error) {
	id := a.Data[DataCustomerID]
	if id != "" && !isID(id) {
		return "", fmt.Errorf("plesk: invalid customer id %q", id)
	}
	return id, nil
}

func isID(s string) bool {
	n, err := strconv.ParseUint(s, 10, 63)
	return err == nil && n > 0
}

// call sends one operation and returns its single result.
func (m *Module) call(ctx context.Context, s provision.Server, op string, p *packet) (result, error) {
	u, err := m.url(s)
	if err != nil {
		return result{}, fmt.Errorf("plesk: %s: %w", op, err)
	}
	u = u.JoinPath("enterprise", "control", "agent.php")
	b, err := xml.Marshal(p)
	if err != nil {
		return result{}, fmt.Errorf("plesk: %s: %w", op, err)
	}
	b = append([]byte(xml.Header), b...)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.String(), bytes.NewReader(b))
	if err != nil {
		return result{}, fmt.Errorf("plesk: %s: %w", op, err)
	}
	req.Header.Set("Content-Type", "text/xml; charset=utf-8")
	if s.Username != "" {
		req.Header.Set("HTTP_AUTH_LOGIN", s.Username)
		req.Header.Set("HTTP_AUTH_PASSWD", s.Secret)
	} else {
		req.Header.Set("KEY", s.Secret)
	}
	resp, err := panel.Do(panel.Client(m.Client, s), req)
	if err != nil {
		return result{}, fmt.Errorf("plesk: %s: %w", op, err)
	}
	if !resp.OK() {
		return result{}, fmt.Errorf("plesk: %s: HTTP %s", op, resp.Status)
	}
	return parse(op, resp.Body)
}

func (m *Module) url(s provision.Server) (*url.URL, error) {
	if m.base != nil {
		return m.base(s)
	}
	return panel.BaseURL(s, DefaultPort)
}

// parse finds the outcome in a response packet. Plesk nests the
// <result> under <operator><operation>, or reports packet-level failures
// (bad credentials, malformed packet) in <system>; any of them failing is
// an *Error. A request here carries one operation, so exactly one result
// is expected.
func parse(op string, body []byte) (result, error) {
	d := xml.NewDecoder(bytes.NewReader(body))
	var rs []result
	for {
		tok, err := d.Token()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return result{}, fmt.Errorf("plesk: %s: malformed response: %w", op, err)
		}
		se, ok := tok.(xml.StartElement)
		if !ok || se.Name.Local != "system" && se.Name.Local != "result" {
			continue
		}
		var r result
		if err := d.DecodeElement(&r, &se); err != nil {
			return result{}, fmt.Errorf("plesk: %s: malformed response: %w", op, err)
		}
		if r.Status != "ok" {
			text := strings.TrimSpace(r.ErrText)
			if text == "" {
				text = "status " + strconv.Quote(r.Status)
			}
			return result{}, &Error{Op: op, Code: r.ErrCode, Text: text}
		}
		rs = append(rs, r)
	}
	if len(rs) != 1 {
		return result{}, fmt.Errorf("plesk: %s: %d results in response, want 1", op, len(rs))
	}
	return rs[0], nil
}

// result is an operation's outcome; only the fields we use.
type result struct {
	Status  string `xml:"status"`
	ErrCode int    `xml:"errcode"`
	ErrText string `xml:"errtext"`
	ID      string `xml:"id"`
	GUID    string `xml:"guid"`
}

// The request packet. Exactly one operator is set per request.
type packet struct {
	XMLName     xml.Name     `xml:"packet"`
	Server      *serverOps   `xml:"server,omitempty"`
	Customer    *customerOps `xml:"customer,omitempty"`
	Webspace    *webspaceOps `xml:"webspace,omitempty"`
	ServicePlan *planOps     `xml:"service-plan,omitempty"`
}

type serverOps struct {
	Get *serverGet `xml:"get,omitempty"`
}

type serverGet struct {
	GenInfo struct{} `xml:"gen_info"`
}

type filter struct {
	ID   string `xml:"id,omitempty"`
	Name string `xml:"name,omitempty"`
}

type byFilter struct {
	Filter filter `xml:"filter"`
}

type customerOps struct {
	Add *customerAdd `xml:"add,omitempty"`
	Set *customerSet `xml:"set,omitempty"`
	Del *byFilter    `xml:"del,omitempty"`
}

type customerAdd struct {
	GenInfo customerInfo `xml:"gen_info"`
}

type customerSet struct {
	Filter filter         `xml:"filter"`
	Values customerValues `xml:"values"`
}

type customerValues struct {
	GenInfo customerInfo `xml:"gen_info"`
}

type customerInfo struct {
	Company  string `xml:"cname,omitempty"`
	Name     string `xml:"pname,omitempty"`
	Login    string `xml:"login,omitempty"`
	Password string `xml:"passwd,omitempty"`
	Email    string `xml:"email,omitempty"`
	Country  string `xml:"country,omitempty"`
}

type webspaceOps struct {
	Add    *webspaceAdd        `xml:"add,omitempty"`
	Set    *webspaceSet        `xml:"set,omitempty"`
	Del    *byFilter           `xml:"del,omitempty"`
	Switch *switchSubscription `xml:"switch-subscription,omitempty"`
}

type webspaceAdd struct {
	GenSetup genSetup `xml:"gen_setup"`
	Hosting  *hosting `xml:"hosting,omitempty"`
	PlanName string   `xml:"plan-name,omitempty"`
}

type genSetup struct {
	Name    string `xml:"name,omitempty"`
	OwnerID string `xml:"owner-id,omitempty"`
	HType   string `xml:"htype,omitempty"`
	IP      string `xml:"ip_address,omitempty"`
	Status  string `xml:"status,omitempty"`
}

type hosting struct {
	VrtHst vrtHst `xml:"vrt_hst"`
}

type vrtHst struct {
	Props []property `xml:"property"`
	IP    string     `xml:"ip_address,omitempty"`
}

type property struct {
	Name  string `xml:"name"`
	Value string `xml:"value"`
}

type webspaceSet struct {
	Filter filter         `xml:"filter"`
	Values webspaceValues `xml:"values"`
}

type webspaceValues struct {
	GenSetup *genSetup `xml:"gen_setup,omitempty"`
	Hosting  *hosting  `xml:"hosting,omitempty"`
}

type switchSubscription struct {
	Filter   filter `xml:"filter"`
	PlanGUID string `xml:"plan-guid"`
}

type planOps struct {
	Get *byFilter `xml:"get,omitempty"`
}
