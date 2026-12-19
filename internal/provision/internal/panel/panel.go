// Package panel is the plumbing the provisioning modules share and nothing
// more: endpoint URLs, the per-server TLS policy, bounded response reading
// and the naming rules control panels have in common.
package panel

import (
	"crypto/tls"
	"errors"
	"io"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/provision"
)

// Timeout bounds every request a module makes.
const Timeout = 60 * time.Second

// maxBody caps how much of a response is read; no panel answer we parse is
// anywhere near it, so hitting it means something is wrong.
const maxBody = 8 << 20

// NewClient returns the client modules are constructed with.
func NewClient() *http.Client { return provision.HTTPClient(Timeout) }

// Client returns the client to use for s. Servers marked Secure get c as
// is, with full certificate verification. For the others — panels on a
// fresh install almost always present a self-signed certificate — it
// returns a copy of c whose transport skips verification.
//
// Risk: without verification anyone on the path between us and the panel
// can impersonate it and read the credentials we send. The copy is made per
// call and keeps no idle connections, so the downgrade can never leak into
// requests for other servers through a shared pool. A client whose
// transport is not an *http.Transport is returned unchanged, i.e. verifying.
func Client(c *http.Client, s provision.Server) *http.Client {
	if c == nil {
		c = NewClient()
	}
	if s.Secure {
		return c
	}
	var t *http.Transport
	switch rt := c.Transport.(type) {
	case nil:
		t = http.DefaultTransport.(*http.Transport).Clone()
	case *http.Transport:
		t = rt.Clone()
	default:
		return c
	}
	if t.TLSClientConfig == nil {
		t.TLSClientConfig = &tls.Config{}
	}
	t.TLSClientConfig.InsecureSkipVerify = true //nolint:gosec // G402: deliberate; the admin turned verification off for this server, see the risk above
	t.DisableKeepAlives = true
	cc := *c
	cc.Transport = t
	return &cc
}

// BaseURL returns https://host:port for s, using defPort when s.Port is 0.
// The hostname is preferred over the IP so certificates can match.
func BaseURL(s provision.Server, defPort int) (*url.URL, error) {
	host := s.Hostname
	if host == "" {
		host = s.IP
	}
	if !ValidHost(host) {
		return nil, errors.New("invalid server hostname")
	}
	port := s.Port
	if port == 0 {
		port = defPort
	}
	if port < 1 || port > 65535 {
		return nil, errors.New("invalid server port")
	}
	return &url.URL{Scheme: "https", Host: net.JoinHostPort(host, strconv.Itoa(port))}, nil
}

// Response is what Do returns: the status line, headers and the body,
// already read in full. Unlike an *http.Response there is nothing to close.
type Response struct {
	Status     string // e.g. "200 OK"
	StatusCode int    // e.g. 200
	Header     http.Header
	Body       []byte
}

// OK reports whether r has a 2xx status.
func (r *Response) OK() bool { return r.StatusCode/100 == 2 }

// Do sends req and returns the response with its body read (and closed).
// The status is not checked: every panel reports errors its own way.
func Do(c *http.Client, req *http.Request) (*Response, error) {
	resp, err := c.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody+1))
	if err != nil {
		return nil, err
	}
	if len(body) > maxBody {
		return nil, errors.New("response too large")
	}
	return &Response{Status: resp.Status, StatusCode: resp.StatusCode, Header: resp.Header, Body: body}, nil
}

// Param returns the client's configurable option key if set, else the
// product setting of the same name.
func Param(a provision.Account, key string) string {
	if v := a.Options[key]; v != "" {
		return v
	}
	return a.Product[key]
}

// ValidHost reports whether h is an IP address or a DNS host name.
func ValidHost(h string) bool {
	return net.ParseIP(h) != nil || validName(h, 1)
}

// ValidDomain reports whether d is a DNS name of at least two labels,
// in ASCII (IDNs must already be in punycode).
func ValidDomain(d string) bool { return validName(d, 2) }

// validName checks RFC 1123 host name syntax with at least min labels.
func validName(s string, min int) bool {
	if len(s) == 0 || len(s) > 253 {
		return false
	}
	labels, n := 1, 0
	for i := 0; i < len(s); i++ {
		c := s[i]
		switch {
		case c == '.':
			if n == 0 || s[i-1] == '-' {
				return false
			}
			labels, n = labels+1, 0
			continue
		case c == '-':
			if n == 0 {
				return false
			}
		case isAlnum(c):
		default:
			return false
		}
		if n++; n > 63 {
			return false
		}
	}
	return n > 0 && s[len(s)-1] != '-' && labels >= min
}

// ValidUsername reports whether u is a lower-case login name of at most max
// bytes that starts with a letter and has only letters and digits — the
// rule every supported panel accepts.
func ValidUsername(u string, max int) bool {
	if len(u) == 0 || len(u) > max || u[0] < 'a' || u[0] > 'z' {
		return false
	}
	for i := 0; i < len(u); i++ {
		if !isLowerAlnum(u[i]) {
			return false
		}
	}
	return true
}

// Username derives a login name from a domain, deterministically, so that
// a retried Create asks for the same name:
//
//  1. drop a leading "www." (unless that would leave a single label) and
//     everything from the first remaining dot,
//  2. lower-case, and keep only ASCII letters and digits,
//  3. if the result starts with a digit (or is empty), prefix "u",
//  4. cut to max bytes.
//
// "www.My-Shop.example" gives "myshop"; "4you.net" gives "u4you". Two
// domains can map to the same name; the panel then refuses the second, and
// the caller should pass Account.Username explicitly.
func Username(domain string, max int) string {
	if len(domain) > 4 && strings.EqualFold(domain[:4], "www.") && strings.Contains(domain[4:], ".") {
		domain = domain[4:]
	}
	var b []byte
	for i := 0; i < len(domain) && domain[i] != '.'; i++ {
		c := domain[i]
		if 'A' <= c && c <= 'Z' {
			c += 'a' - 'A'
		}
		if isLowerAlnum(c) {
			b = append(b, c)
		}
	}
	if len(b) == 0 || b[0] < 'a' {
		b = append([]byte{'u'}, b...)
	}
	if len(b) > max {
		b = b[:max]
	}
	return string(b)
}

func isLowerAlnum(c byte) bool { return 'a' <= c && c <= 'z' || '0' <= c && c <= '9' }

func isAlnum(c byte) bool { return isLowerAlnum(c) || 'A' <= c && c <= 'Z' }
