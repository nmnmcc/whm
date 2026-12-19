// Package paneltest is a scripted fake control panel for module tests: it
// answers requests with canned responses, in order, and records what it was
// asked so tests can assert the exact requests a module made.
package paneltest

import (
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"sync"
	"testing"
)

// Request is a request as the fake panel received it.
type Request struct {
	Method string
	Path   string
	Query  url.Values
	Header http.Header
	Body   string
	Form   url.Values // the body, when urlencoded
}

// Response is a canned answer. A zero Status means 200.
type Response struct {
	Status      int
	ContentType string
	Header      map[string]string
	Body        string
}

// Server is the fake panel.
type Server struct {
	srv   *httptest.Server
	mu    sync.Mutex
	resps []Response
	reqs  []Request
}

// New starts a fake panel that answers with resps in order and fails t if
// it receives more requests than that. It is closed when t ends.
func New(t testing.TB, resps ...Response) *Server {
	s := &Server{resps: resps}
	s.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		req := Request{Method: r.Method, Path: r.URL.Path, Query: r.URL.Query(), Header: r.Header, Body: string(body)}
		if r.Header.Get("Content-Type") == "application/x-www-form-urlencoded" {
			req.Form, _ = url.ParseQuery(string(body))
		}
		s.mu.Lock()
		s.reqs = append(s.reqs, req)
		n := len(s.reqs)
		s.mu.Unlock()
		if n > len(s.resps) {
			t.Errorf("unexpected request #%d: %s %s", n, r.Method, r.URL)
			http.Error(w, "unexpected", http.StatusTeapot)
			return
		}
		resp := s.resps[n-1]
		for k, v := range resp.Header {
			w.Header().Set(k, v)
		}
		if resp.ContentType != "" {
			w.Header().Set("Content-Type", resp.ContentType)
		}
		if resp.Status != 0 {
			w.WriteHeader(resp.Status)
		}
		_, _ = io.WriteString(w, resp.Body) // a failed write shows up in the module under test
	}))
	t.Cleanup(s.srv.Close)
	return s
}

// URL is the fake panel's base URL (plain HTTP).
func (s *Server) URL() *url.URL {
	u, err := url.Parse(s.srv.URL)
	if err != nil {
		panic(err)
	}
	return u
}

// Requests returns what the fake panel has received so far.
func (s *Server) Requests() []Request {
	s.mu.Lock()
	defer s.mu.Unlock()
	return append([]Request(nil), s.reqs...)
}
