// Package namesilo is the registrar integration for NameSilo.
//
// The API is one GET per operation, https://www.namesilo.com/api/OPERATION,
// authenticated by a key in the query string, answering with a document
// whose reply/code is 300 on success. The key travels in the URL, so this
// package takes care never to let a URL reach an error message.
//
// NameSilo can answer in XML or in JSON. This package asks for XML: the
// JSON form is a mechanical translation of the XML in which an element that
// occurs once becomes an object and one that occurs twice becomes an array,
// so its shape depends on the data. encoding/xml maps repeated elements to
// slices whatever their number.
package namesilo

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/registrar"
)

const (
	liveBase    = "https://www.namesilo.com/api/"
	sandboxBase = "https://ote.namesilo.com/api/"

	maxNameservers = 13
	maxBody        = 4 << 20
)

// Reply codes. 300 is plain success. For registrations and transfers 301
// and 302 also mean the order went through: 301 that some nameservers were
// rejected and NameSilo's defaults were used, 302 that the contact details
// were rejected and the account's default contact profile was used.
const (
	codeOK         = 300
	codeDefaultNS  = 301
	codeDefaultCon = 302
)

// ErrAuthCodeEmailed is returned by EPPCode after NameSilo has accepted the
// request: NameSilo never discloses an auth code through its API, it emails
// it to the domain's administrative contact. Callers should tell the client
// to check that mailbox rather than report a failure.
var ErrAuthCodeEmailed = registrar.ErrSentByEmail

// Registrar talks to the NameSilo API. Create one with New.
type Registrar struct {
	client *http.Client
	base   string // overrides the endpoint; set only by tests
}

var _ registrar.Registrar = (*Registrar)(nil)

// New returns a Registrar whose requests time out after 60 seconds.
func New() *Registrar {
	return &Registrar{client: &http.Client{Timeout: 60 * time.Second}}
}

// Name returns "namesilo".
func (*Registrar) Name() string { return "namesilo" }

// Label returns the human-readable name.
func (*Registrar) Label() string { return "NameSilo" }

// Fields describes the configuration.
func (*Registrar) Fields() []plugin.Field {
	return []plugin.Field{
		{Key: "api_key", Label: "API key", Kind: plugin.Password, Required: true,
			Description: "Generated under Account > API Manager. Restrict it to this server's IP address."},
		{Key: "sandbox", Label: "Use the OTE (test) environment", Kind: plugin.Bool,
			Description: "Send requests to ote.namesilo.com, which needs its own API key."},
	}
}

// Check asks for the availability of names, answering in the same order.
// A name NameSilo lists neither as available nor otherwise is reported as
// unavailable.
func (r *Registrar) Check(ctx context.Context, cfg plugin.Config, names []string) ([]registrar.Availability, error) {
	const op = "checkRegisterAvailability"
	if len(names) == 0 {
		return nil, nil
	}
	for _, n := range names {
		if err := registrar.CheckName(n); err != nil {
			return nil, fail(op, "", err)
		}
	}
	var res struct {
		Reply struct {
			Available []struct {
				Name    string `xml:",chardata"`
				Premium string `xml:"premium,attr"`
			} `xml:"available>domain"`
		} `xml:"reply"`
	}
	v := url.Values{"domains": {strings.Join(names, ",")}}
	if err := r.call(ctx, cfg, op, "", v, &res, codeOK); err != nil {
		return nil, err
	}
	avail := map[string]bool{} // name -> premium
	for _, d := range res.Reply.Available {
		avail[strings.ToLower(strings.TrimSpace(d.Name))] = truth(d.Premium)
	}
	out := make([]registrar.Availability, len(names))
	for i, n := range names {
		premium, ok := avail[n]
		out[i] = registrar.Availability{Name: n, Available: ok, Premium: premium}
	}
	return out, nil
}

// Register registers d.Name for d.Years, with auto-renewal off: renewals
// are this system's decision. When d.Registrant is empty the account's
// default contact profile is used.
func (r *Registrar) Register(ctx context.Context, cfg plugin.Config, d registrar.Domain) error {
	const op = "registerDomain"
	if d.Years < 1 || d.Years > 10 {
		return fail(op, d.Name, fmt.Errorf("cannot register for %d years", d.Years))
	}
	v, err := order(d)
	if err != nil {
		return fail(op, d.Name, err)
	}
	v.Set("years", strconv.Itoa(d.Years))
	return r.call(ctx, cfg, op, d.Name, v, nil, codeOK, codeDefaultNS, codeDefaultCon)
}

// Transfer requests a transfer in of d.Name using d.EPPCode. NameSilo adds
// the registry's one-year extension; d.Years is not sent.
func (r *Registrar) Transfer(ctx context.Context, cfg plugin.Config, d registrar.Domain) error {
	const op = "transferDomain"
	if d.EPPCode == "" {
		return fail(op, d.Name, errors.New("no auth code"))
	}
	v, err := order(d)
	if err != nil {
		return fail(op, d.Name, err)
	}
	v.Set("auth", d.EPPCode)
	return r.call(ctx, cfg, op, d.Name, v, nil, codeOK, codeDefaultNS, codeDefaultCon)
}

// order builds the parameters registration and transfer share.
func order(d registrar.Domain) (url.Values, error) {
	if err := registrar.CheckName(d.Name); err != nil {
		return nil, err
	}
	v := url.Values{
		"domain":     {d.Name},
		"private":    {flag(d.IDProtection)},
		"auto_renew": {"0"},
	}
	if err := setNameservers(v, d.Nameservers, false); err != nil {
		return nil, err
	}
	setContact(v, d.Registrant)
	return v, nil
}

// Renew renews name for years.
func (r *Registrar) Renew(ctx context.Context, cfg plugin.Config, name string, years int) error {
	const op = "renewDomain"
	if err := registrar.CheckName(name); err != nil {
		return fail(op, name, err)
	}
	if years < 1 || years > 10 {
		return fail(op, name, fmt.Errorf("cannot renew for %d years", years))
	}
	v := url.Values{"domain": {name}, "years": {strconv.Itoa(years)}}
	return r.call(ctx, cfg, op, name, v, nil, codeOK)
}

// Info reads name's expiry date, status, nameservers and lock.
func (r *Registrar) Info(ctx context.Context, cfg plugin.Config, name string) (registrar.Info, error) {
	const op = "getDomainInfo"
	if err := registrar.CheckName(name); err != nil {
		return registrar.Info{}, fail(op, name, err)
	}
	var res struct {
		Reply struct {
			Expires     string       `xml:"expires"`
			Status      string       `xml:"status"`
			Locked      string       `xml:"locked"`
			Nameservers []nameserver `xml:"nameservers>nameserver"`
		} `xml:"reply"`
	}
	if err := r.call(ctx, cfg, op, name, url.Values{"domain": {name}}, &res, codeOK); err != nil {
		return registrar.Info{}, err
	}
	rep := res.Reply
	exp, err := date.Parse(strings.TrimSpace(rep.Expires))
	if err != nil {
		return registrar.Info{}, fail(op, name, err)
	}
	slices.SortStableFunc(rep.Nameservers, func(a, b nameserver) int {
		return a.Position - b.Position
	})
	info := registrar.Info{
		Expires: exp,
		Status:  status(rep.Status),
		Locked:  truth(rep.Locked),
	}
	for _, ns := range rep.Nameservers {
		info.Nameservers = append(info.Nameservers, strings.ToLower(strings.TrimSpace(ns.Host)))
	}
	return info, nil
}

type nameserver struct {
	Host     string `xml:",chardata"`
	Position int    `xml:"position,attr"`
}

// SetNameservers replaces name's nameservers with ns (1 to 13 hosts).
func (r *Registrar) SetNameservers(ctx context.Context, cfg plugin.Config, name string, ns []string) error {
	const op = "changeNameServers"
	if err := registrar.CheckName(name); err != nil {
		return fail(op, name, err)
	}
	v := url.Values{"domain": {name}}
	if err := setNameservers(v, ns, true); err != nil {
		return fail(op, name, err)
	}
	return r.call(ctx, cfg, op, name, v, nil, codeOK)
}

// EPPCode asks NameSilo to email name's auth code to the domain's
// administrative contact. It never returns a code: on success the error is
// ErrAuthCodeEmailed.
func (r *Registrar) EPPCode(ctx context.Context, cfg plugin.Config, name string) (string, error) {
	const op = "retrieveAuthCode"
	if err := registrar.CheckName(name); err != nil {
		return "", fail(op, name, err)
	}
	if err := r.call(ctx, cfg, op, name, url.Values{"domain": {name}}, nil, codeOK); err != nil {
		return "", err
	}
	return "", ErrAuthCodeEmailed
}

// SetLock sets or clears name's registrar transfer lock.
func (r *Registrar) SetLock(ctx context.Context, cfg plugin.Config, name string, locked bool) error {
	op := "domainUnlock"
	if locked {
		op = "domainLock"
	}
	if err := registrar.CheckName(name); err != nil {
		return fail(op, name, err)
	}
	return r.call(ctx, cfg, op, name, url.Values{"domain": {name}}, nil, codeOK)
}

// call performs operation op on subject (a domain, for error messages) and
// decodes the reply into out, which may be nil. Any reply code not in ok is
// an error carrying NameSilo's detail message.
func (r *Registrar) call(ctx context.Context, cfg plugin.Config, op, subject string, v url.Values, out any, ok ...int) error {
	key := cfg["api_key"]
	if key == "" {
		return fail(op, subject, errors.New("api_key is not configured"))
	}
	base := liveBase
	switch {
	case r.base != "":
		base = r.base
	case cfg.Bool("sandbox"):
		base = sandboxBase
	}
	v.Set("version", "1")
	v.Set("type", "xml")
	v.Set("key", key)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+op+"?"+v.Encode(), nil)
	if err != nil {
		return fail(op, subject, errors.New("building request failed"))
	}
	body, err := r.fetch(req)
	if err != nil {
		return fail(op, subject, err)
	}
	var st struct {
		Reply struct {
			Code   string `xml:"code"`
			Detail string `xml:"detail"`
		} `xml:"reply"`
	}
	if err := xml.Unmarshal(body, &st); err != nil {
		return fail(op, subject, fmt.Errorf("decoding reply: %w", err))
	}
	code, err := strconv.Atoi(strings.TrimSpace(st.Reply.Code))
	if err != nil {
		return fail(op, subject, fmt.Errorf("reply has no valid code (%q)", st.Reply.Code))
	}
	if !slices.Contains(ok, code) {
		return fail(op, subject, fmt.Errorf("%s (code %d)", strings.TrimSpace(st.Reply.Detail), code))
	}
	if out != nil {
		if err := xml.Unmarshal(body, out); err != nil {
			return fail(op, subject, fmt.Errorf("decoding reply: %w", err))
		}
	}
	return nil
}

// fetch performs req and returns the body of a 200 response.
func (r *Registrar) fetch(req *http.Request) ([]byte, error) {
	resp, err := r.client.Do(req)
	if err != nil {
		// A *url.Error quotes the URL, and the URL holds the API key.
		if ue, ok := errors.AsType[*url.Error](err); ok {
			err = ue.Err
		}
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	if err != nil {
		return nil, fmt.Errorf("reading reply: %w", err)
	}
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("HTTP status %s", resp.Status)
	}
	return body, nil
}

func fail(op, subject string, err error) error {
	if subject == "" {
		return fmt.Errorf("namesilo: %s: %w", op, err)
	}
	return fmt.Errorf("namesilo: %s %s: %w", op, subject, err)
}

// setNameservers sets ns1..nsN. An empty list is an error only if required;
// otherwise NameSilo applies the account's default nameservers.
func setNameservers(v url.Values, ns []string, required bool) error {
	if len(ns) == 0 && required {
		return errors.New("no nameservers given")
	}
	if len(ns) > maxNameservers {
		return fmt.Errorf("%d nameservers given, at most %d allowed", len(ns), maxNameservers)
	}
	for i, h := range ns {
		if err := registrar.CheckName(h); err != nil {
			return err
		}
		v.Set("ns"+strconv.Itoa(i+1), h)
	}
	return nil
}

// setContact sends c as the domain's contact unless it is empty, in which
// case NameSilo uses the account's default contact profile.
func setContact(v url.Values, c registrar.Contact) {
	if c == (registrar.Contact{}) {
		return
	}
	for k, s := range map[string]string{
		"fn": c.FirstName, "ln": c.LastName, "cp": c.Company,
		"ad": c.Address1, "ad2": c.Address2, "cy": c.City,
		"st": c.State, "zp": c.Postcode, "ct": c.Country,
		"em": c.Email, "ph": c.Phone,
	} {
		if s != "" {
			v.Set(k, s)
		}
	}
}

// status maps NameSilo's status text onto registrar.Info's vocabulary.
func status(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	return strings.ReplaceAll(s, " ", "_")
}

func truth(s string) bool {
	switch strings.ToLower(strings.TrimSpace(s)) {
	case "1", "yes", "true":
		return true
	}
	return false
}

func flag(b bool) string {
	if b {
		return "1"
	}
	return "0"
}
