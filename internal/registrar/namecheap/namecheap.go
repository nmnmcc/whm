// Package namecheap is the registrar integration for Namecheap.
//
// The API is a single endpoint, https://api.namecheap.com/xml.response,
// taking a Command and global credentials (ApiUser, ApiKey, UserName,
// ClientIp) and answering with an ApiResponse document whose Status
// attribute is "OK" or "ERROR". Requests are sent as POSTed forms, which
// keeps the key out of URLs; Namecheap only answers requests whose ClientIp
// is whitelisted on the account.
package namecheap

import (
	"context"
	"encoding/xml"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/netip"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/registrar"
)

const (
	liveURL    = "https://api.namecheap.com/xml.response"
	sandboxURL = "https://api.sandbox.namecheap.com/xml.response"

	maxNameservers = 12
	maxBody        = 4 << 20
)

// Registrar talks to the Namecheap API. Create one with New.
type Registrar struct {
	client *http.Client
	base   string // overrides the endpoint; set only by tests
}

var _ registrar.Registrar = (*Registrar)(nil)

// New returns a Registrar whose requests time out after 60 seconds.
func New() *Registrar {
	return &Registrar{client: &http.Client{Timeout: 60 * time.Second}}
}

// Name returns "namecheap".
func (*Registrar) Name() string { return "namecheap" }

// Label returns the human-readable name.
func (*Registrar) Label() string { return "Namecheap" }

// Fields describes the configuration.
func (*Registrar) Fields() []plugin.Field {
	return []plugin.Field{
		{Key: "api_user", Label: "API user", Kind: plugin.Text, Required: true},
		{Key: "api_key", Label: "API key", Kind: plugin.Password, Required: true},
		{Key: "username", Label: "Username", Kind: plugin.Text,
			Description: "The account the commands act on; defaults to the API user."},
		{Key: "client_ip", Label: "Client IP address", Kind: plugin.Text, Required: true,
			Description: "This server's public IP address, as whitelisted in Namecheap's API settings."},
		{Key: "sandbox", Label: "Use the sandbox", Kind: plugin.Bool,
			Description: "Send requests to api.sandbox.namecheap.com, which needs its own account."},
	}
}

// commandResponse holds whichever result element a command returns.
type commandResponse struct {
	Check []struct {
		Domain    string `xml:"Domain,attr"`
		Available string `xml:"Available,attr"`
		Premium   string `xml:"IsPremiumName,attr"`
	} `xml:"DomainCheckResult"`
	Create *struct {
		Registered string `xml:"Registered,attr"`
	} `xml:"DomainCreateResult"`
	Transfer *struct {
		Transfer string `xml:"Transfer,attr"`
		Status   string `xml:"StatusDescription,attr"`
	} `xml:"DomainTransferCreateResult"`
	Renew *struct {
		Renew string `xml:"Renew,attr"`
	} `xml:"DomainRenewResult"`
	Info *struct {
		Status  string   `xml:"Status,attr"`
		Expires string   `xml:"DomainDetails>ExpiredDate"`
		DNS     []string `xml:"DnsDetails>Nameserver"`
	} `xml:"DomainGetInfoResult"`
	SetCustom *struct {
		Updated string `xml:"Updated,attr"`
	} `xml:"DomainDNSSetCustomResult"`
	GetLock *struct {
		Locked string `xml:"RegistrarLockStatus,attr"`
	} `xml:"DomainGetRegistrarLockResult"`
	SetLock *struct {
		Success string `xml:"IsSuccess,attr"`
	} `xml:"DomainSetRegistrarLockResult"`
}

// Check asks for the availability of names, answering in the same order.
// A name missing from the reply is reported as unavailable.
func (r *Registrar) Check(ctx context.Context, cfg plugin.Config, names []string) ([]registrar.Availability, error) {
	const cmd = "namecheap.domains.check"
	if len(names) == 0 {
		return nil, nil
	}
	for _, n := range names {
		if err := registrar.CheckName(n); err != nil {
			return nil, fail(cmd, "", err)
		}
	}
	res, err := r.call(ctx, cfg, cmd, "", url.Values{"DomainList": {strings.Join(names, ",")}})
	if err != nil {
		return nil, err
	}
	seen := map[string]registrar.Availability{}
	for _, c := range res.Check {
		n := strings.ToLower(c.Domain)
		seen[n] = registrar.Availability{Name: n, Available: truth(c.Available), Premium: truth(c.Premium)}
	}
	out := make([]registrar.Availability, len(names))
	for i, n := range names {
		out[i] = seen[n]
		out[i].Name = n
	}
	return out, nil
}

// Register registers d.Name for d.Years with d.Registrant as every contact
// (registrant, technical, administrative and billing). With no nameservers
// the domain uses Namecheap's own DNS.
func (r *Registrar) Register(ctx context.Context, cfg plugin.Config, d registrar.Domain) error {
	const cmd = "namecheap.domains.create"
	if err := registrar.CheckName(d.Name); err != nil {
		return fail(cmd, d.Name, err)
	}
	if d.Years < 1 || d.Years > 10 {
		return fail(cmd, d.Name, fmt.Errorf("cannot register for %d years", d.Years))
	}
	v := url.Values{
		"DomainName":        {d.Name},
		"Years":             {strconv.Itoa(d.Years)},
		"AddFreeWhoisguard": {yesno(d.IDProtection)},
		"WGEnabled":         {yesno(d.IDProtection)},
	}
	if len(d.Nameservers) > 0 {
		ns, err := nameservers(d.Nameservers)
		if err != nil {
			return fail(cmd, d.Name, err)
		}
		v.Set("Nameservers", ns)
	}
	if err := setContacts(v, d.Registrant); err != nil {
		return fail(cmd, d.Name, err)
	}
	res, err := r.call(ctx, cfg, cmd, d.Name, v)
	if err != nil {
		return err
	}
	if res.Create == nil || !truth(res.Create.Registered) {
		return fail(cmd, d.Name, errors.New("the registrar did not confirm the registration"))
	}
	return nil
}

// Transfer requests a transfer in of d.Name using d.EPPCode. Namecheap
// keeps the losing registrar's contacts and adds the registry's one-year
// extension, so d.Registrant and d.Years are not sent.
func (r *Registrar) Transfer(ctx context.Context, cfg plugin.Config, d registrar.Domain) error {
	const cmd = "namecheap.domains.transfer.create"
	if err := registrar.CheckName(d.Name); err != nil {
		return fail(cmd, d.Name, err)
	}
	if d.EPPCode == "" {
		return fail(cmd, d.Name, errors.New("no auth code"))
	}
	v := url.Values{
		"DomainName":        {d.Name},
		"Years":             {"1"},
		"EPPCode":           {d.EPPCode},
		"AddFreeWhoisguard": {yesno(d.IDProtection)},
		"WGEnable":          {yesno(d.IDProtection)},
	}
	res, err := r.call(ctx, cfg, cmd, d.Name, v)
	if err != nil {
		return err
	}
	if res.Transfer == nil || !truth(res.Transfer.Transfer) {
		msg := "Namecheap did not accept the transfer"
		if res.Transfer != nil && res.Transfer.Status != "" {
			msg += ": " + res.Transfer.Status
		}
		return fail(cmd, d.Name, errors.New(msg))
	}
	return nil
}

// Renew renews name for years.
func (r *Registrar) Renew(ctx context.Context, cfg plugin.Config, name string, years int) error {
	const cmd = "namecheap.domains.renew"
	if err := registrar.CheckName(name); err != nil {
		return fail(cmd, name, err)
	}
	if years < 1 || years > 10 {
		return fail(cmd, name, fmt.Errorf("cannot renew for %d years", years))
	}
	res, err := r.call(ctx, cfg, cmd, name, url.Values{"DomainName": {name}, "Years": {strconv.Itoa(years)}})
	if err != nil {
		return err
	}
	if res.Renew == nil || !truth(res.Renew.Renew) {
		return fail(cmd, name, errors.New("the registrar did not confirm the renewal"))
	}
	return nil
}

// Info reads name's expiry date, status and nameservers, then its
// registrar lock, which Namecheap reports through a separate command.
func (r *Registrar) Info(ctx context.Context, cfg plugin.Config, name string) (registrar.Info, error) {
	const cmd = "namecheap.domains.getInfo"
	if err := registrar.CheckName(name); err != nil {
		return registrar.Info{}, fail(cmd, name, err)
	}
	res, err := r.call(ctx, cfg, cmd, name, url.Values{"DomainName": {name}})
	if err != nil {
		return registrar.Info{}, err
	}
	if res.Info == nil {
		return registrar.Info{}, fail(cmd, name, errors.New("reply has no DomainGetInfoResult"))
	}
	exp, err := time.Parse("01/02/2006", strings.TrimSpace(res.Info.Expires))
	if err != nil {
		return registrar.Info{}, fail(cmd, name, fmt.Errorf("expiry date %q is not MM/DD/YYYY", res.Info.Expires))
	}
	info := registrar.Info{Expires: date.Of(exp), Status: status(res.Info.Status)}
	for _, ns := range res.Info.DNS {
		info.Nameservers = append(info.Nameservers, strings.ToLower(strings.TrimSpace(ns)))
	}

	const lockCmd = "namecheap.domains.getRegistrarLock"
	res, err = r.call(ctx, cfg, lockCmd, name, url.Values{"DomainName": {name}})
	if err != nil {
		return registrar.Info{}, err
	}
	if res.GetLock == nil {
		return registrar.Info{}, fail(lockCmd, name, errors.New("reply has no DomainGetRegistrarLockResult"))
	}
	info.Locked = truth(res.GetLock.Locked)
	return info, nil
}

// SetNameservers points name at ns (1 to 12 hosts).
func (r *Registrar) SetNameservers(ctx context.Context, cfg plugin.Config, name string, ns []string) error {
	const cmd = "namecheap.domains.dns.setCustom"
	sld, tld, err := registrar.Split(name)
	if err != nil {
		return fail(cmd, name, err)
	}
	if len(ns) == 0 {
		return fail(cmd, name, errors.New("no nameservers given"))
	}
	list, err := nameservers(ns)
	if err != nil {
		return fail(cmd, name, err)
	}
	res, err := r.call(ctx, cfg, cmd, name, url.Values{"SLD": {sld}, "TLD": {tld}, "Nameservers": {list}})
	if err != nil {
		return err
	}
	if res.SetCustom == nil || !truth(res.SetCustom.Updated) {
		return fail(cmd, name, errors.New("the registrar did not confirm the update"))
	}
	return nil
}

// EPPCode returns registrar.ErrNotSupported: Namecheap's API has no command
// that discloses an auth code; the owner requests it from Namecheap's
// dashboard and receives it by email.
func (r *Registrar) EPPCode(_ context.Context, _ plugin.Config, name string) (string, error) {
	return "", fail("epp code", name, registrar.ErrNotSupported)
}

// SetLock sets or clears name's registrar lock.
func (r *Registrar) SetLock(ctx context.Context, cfg plugin.Config, name string, locked bool) error {
	const cmd = "namecheap.domains.setRegistrarLock"
	if err := registrar.CheckName(name); err != nil {
		return fail(cmd, name, err)
	}
	action := "UNLOCK"
	if locked {
		action = "LOCK"
	}
	res, err := r.call(ctx, cfg, cmd, name, url.Values{"DomainName": {name}, "LockAction": {action}})
	if err != nil {
		return err
	}
	if res.SetLock == nil || !truth(res.SetLock.Success) {
		return fail(cmd, name, errors.New("the registrar did not confirm the change"))
	}
	return nil
}

// call runs cmd about subject (a domain, for error messages) and returns
// its CommandResponse. An ApiResponse with Status="ERROR" becomes an error
// carrying Namecheap's messages.
func (r *Registrar) call(ctx context.Context, cfg plugin.Config, cmd, subject string, v url.Values) (*commandResponse, error) {
	for _, k := range []string{"api_user", "api_key", "client_ip"} {
		if cfg[k] == "" {
			return nil, fail(cmd, subject, fmt.Errorf("%s is not configured", k))
		}
	}
	user, key, ip := cfg["api_user"], cfg["api_key"], cfg["client_ip"]
	if _, err := netip.ParseAddr(ip); err != nil {
		return nil, fail(cmd, subject, fmt.Errorf("client_ip %q is not an IP address", ip))
	}
	username := cfg["username"]
	if username == "" {
		username = user
	}
	endpoint := liveURL
	switch {
	case r.base != "":
		endpoint = r.base
	case cfg.Bool("sandbox"):
		endpoint = sandboxURL
	}
	v.Set("ApiUser", user)
	v.Set("ApiKey", key)
	v.Set("UserName", username)
	v.Set("ClientIp", ip)
	v.Set("Command", cmd)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(v.Encode()))
	if err != nil {
		return nil, fail(cmd, subject, errors.New("building request failed"))
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	body, err := r.fetch(req)
	if err != nil {
		return nil, fail(cmd, subject, err)
	}
	var res struct {
		XMLName xml.Name `xml:"ApiResponse"`
		Status  string   `xml:"Status,attr"`
		Errors  []struct {
			Number  string `xml:"Number,attr"`
			Message string `xml:",chardata"`
		} `xml:"Errors>Error"`
		Command commandResponse `xml:"CommandResponse"`
	}
	if err := xml.Unmarshal(body, &res); err != nil {
		return nil, fail(cmd, subject, fmt.Errorf("decoding reply: %w", err))
	}
	if !strings.EqualFold(res.Status, "OK") {
		var msgs []string
		for _, e := range res.Errors {
			msgs = append(msgs, fmt.Sprintf("%s (error %s)", strings.TrimSpace(e.Message), e.Number))
		}
		if len(msgs) == 0 {
			msgs = append(msgs, fmt.Sprintf("status %q with no message", res.Status))
		}
		return nil, fail(cmd, subject, errors.New(strings.Join(msgs, "; ")))
	}
	return &res.Command, nil
}

// fetch performs req and returns the body of a 200 response.
func (r *Registrar) fetch(req *http.Request) ([]byte, error) {
	resp, err := r.client.Do(req)
	if err != nil {
		// Never let a URL reach an error message: it may carry credentials.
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

func fail(cmd, subject string, err error) error {
	if subject == "" {
		return fmt.Errorf("namecheap: %s: %w", cmd, err)
	}
	return fmt.Errorf("namecheap: %s %s: %w", cmd, subject, err)
}

// nameservers checks hosts and joins them as Namecheap's comma list.
func nameservers(hosts []string) (string, error) {
	if len(hosts) > maxNameservers {
		return "", fmt.Errorf("%d nameservers given, at most %d allowed", len(hosts), maxNameservers)
	}
	for _, h := range hosts {
		if err := registrar.CheckName(h); err != nil {
			return "", err
		}
	}
	return strings.Join(hosts, ","), nil
}

// eppPhone matches the +CC.NUMBER form Namecheap requires.
var eppPhone = regexp.MustCompile(`^\+[0-9]{1,3}\.[0-9]{4,14}$`)

// setContacts sends c as the Registrant, Tech, Admin and AuxBilling
// contact, after checking the fields Namecheap requires.
func setContacts(v url.Values, c registrar.Contact) error {
	type field struct{ key, val string }
	fields := []field{
		{"FirstName", c.FirstName}, {"LastName", c.LastName},
		{"Address1", c.Address1}, {"City", c.City},
		{"StateProvince", c.State}, {"PostalCode", c.Postcode},
		{"Country", c.Country}, {"Phone", c.Phone}, {"EmailAddress", c.Email},
	}
	for _, f := range fields {
		if strings.TrimSpace(f.val) == "" {
			return fmt.Errorf("registrant %s is required", f.key)
		}
	}
	if !eppPhone.MatchString(c.Phone) {
		return fmt.Errorf("registrant phone %q is not in +CC.NUMBER form", c.Phone)
	}
	fields = append(fields, field{"Address2", c.Address2}, field{"OrganizationName", c.Company})
	for _, role := range []string{"Registrant", "Tech", "Admin", "AuxBilling"} {
		for _, f := range fields {
			if f.val != "" {
				v.Set(role+f.key, f.val)
			}
		}
	}
	return nil
}

// status maps Namecheap's domain status onto registrar.Info's vocabulary.
func status(s string) string {
	s = strings.ToLower(strings.TrimSpace(s))
	if s == "ok" {
		return "active"
	}
	return strings.ReplaceAll(s, " ", "_")
}

func truth(s string) bool {
	b, _ := strconv.ParseBool(strings.TrimSpace(s))
	return b
}

func yesno(b bool) string {
	if b {
		return "yes"
	}
	return "no"
}
