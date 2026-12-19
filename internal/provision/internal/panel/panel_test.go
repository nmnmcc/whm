package panel

import (
	"net"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"testing"

	"github.com/nmnmcc/whm/internal/provision"
)

func TestValidDomain(t *testing.T) {
	for d, want := range map[string]bool{
		"example.com":           true,
		"a.b.c.example.co.uk":   true,
		"xn--bcher-kva.example": true,
		"Example.COM":           true,
		"example":               false,
		"":                      false,
		".example.com":          false,
		"example.com.":          false,
		"exa_mple.com":          false,
		"-example.com":          false,
		"example-.com":          false,
		"exa mple.com":          false,
		"example.com/x":         false,
		"a..com":                false,
	} {
		if got := ValidDomain(d); got != want {
			t.Errorf("ValidDomain(%q) = %v", d, got)
		}
	}
}

func TestValidHost(t *testing.T) {
	for h, want := range map[string]bool{
		"pve1": true, "panel.example.net": true, "192.0.2.1": true, "2001:db8::1": true,
		"": false, "evil.com/x": false, "user@host": false, "host:22": false,
	} {
		if got := ValidHost(h); got != want {
			t.Errorf("ValidHost(%q) = %v", h, got)
		}
	}
}

func TestBaseURL(t *testing.T) {
	u, err := BaseURL(provision.Server{Hostname: "2001:db8::1"}, 2087)
	if err != nil || u.String() != "https://[2001:db8::1]:2087" {
		t.Errorf("BaseURL = %v, %v", u, err)
	}
	u, err = BaseURL(provision.Server{IP: "192.0.2.1", Port: 8443}, 2087)
	if err != nil || u.String() != "https://192.0.2.1:8443" {
		t.Errorf("BaseURL = %v, %v", u, err)
	}
	for _, s := range []provision.Server{{}, {Hostname: "a/b"}, {Hostname: "a", Port: 70000}} {
		if _, err := BaseURL(s, 1); err == nil {
			t.Errorf("BaseURL(%+v) succeeded", s)
		}
	}
}

func TestUsername(t *testing.T) {
	for _, c := range []struct {
		domain string
		max    int
		want   string
	}{
		{"example.com", 8, "example"},
		{"www.My-Shop.example", 8, "myshop"},
		{"averyveryverylongname.com", 8, "averyver"},
		{"4you.net", 8, "u4you"},
		{"WWW.Example.org", 16, "example"},
		{"www.com", 8, "www"},
	} {
		if got := Username(c.domain, c.max); got != c.want {
			t.Errorf("Username(%q, %d) = %q, want %q", c.domain, c.max, got, c.want)
		}
		if got := Username(c.domain, c.max); !ValidUsername(got, c.max) {
			t.Errorf("Username(%q) = %q is not a valid username", c.domain, got)
		}
	}
}

func TestValidUsername(t *testing.T) {
	for u, want := range map[string]bool{"jo": true, "a1b2": true, "": false, "1ab": false, "Jo": false, "jo-x": false, "abcdefghi": false} {
		if got := ValidUsername(u, 8); got != want {
			t.Errorf("ValidUsername(%q) = %v", u, got)
		}
	}
}

func TestClientTLS(t *testing.T) {
	base := NewClient()
	if c := Client(base, provision.Server{Secure: true}); c != base {
		t.Error("secure server: client was replaced")
	}
	c := Client(base, provision.Server{})
	tr, ok := c.Transport.(*http.Transport)
	if !ok || !tr.TLSClientConfig.InsecureSkipVerify || !tr.DisableKeepAlives {
		t.Fatalf("insecure server: transport %#v", c.Transport)
	}
	if base.Transport != nil {
		t.Error("base client was modified")
	}
	if c.Timeout != Timeout {
		t.Errorf("timeout %v", c.Timeout)
	}
	if http.DefaultTransport.(*http.Transport).TLSClientConfig != nil &&
		http.DefaultTransport.(*http.Transport).TLSClientConfig.InsecureSkipVerify {
		t.Error("default transport was modified")
	}
}

func TestClientAgainstSelfSigned(t *testing.T) {
	srv := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	defer srv.Close()
	u, _ := url.Parse(srv.URL)
	host, port, _ := net.SplitHostPort(u.Host)
	n, _ := strconv.Atoi(port)
	for _, secure := range []bool{false, true} {
		s := provision.Server{Hostname: host, Port: n, Secure: secure}
		base, err := BaseURL(s, 1)
		if err != nil {
			t.Fatal(err)
		}
		req, _ := http.NewRequest(http.MethodGet, base.String(), nil)
		_, _, err = Do(Client(NewClient(), s), req)
		if secure && err == nil {
			t.Error("secure server: self-signed certificate accepted")
		}
		if !secure && err != nil {
			t.Errorf("insecure server: %v", err)
		}
	}
}
