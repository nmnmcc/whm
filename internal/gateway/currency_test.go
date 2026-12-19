package gateway

import (
	"errors"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/nmnmcc/whm/internal/money"
)

func TestDecimals(t *testing.T) {
	for _, tc := range []struct {
		code string
		want int
	}{
		{"USD", 2}, {"usd", 2}, {"EUR", 2}, {"JPY", 0}, {"jpy", 0}, {"KRW", 0},
		{"VND", 0}, {"KWD", 3}, {"BHD", 3}, {"CLF", 4}, {"XYZ", 2}, {"", 2},
	} {
		if got := Decimals(tc.code); got != tc.want {
			t.Errorf("Decimals(%q) = %d, want %d", tc.code, got, tc.want)
		}
	}
}

func TestValidCurrency(t *testing.T) {
	for _, tc := range []struct {
		s  string
		ok bool
	}{
		{"USD", true}, {"usd", true}, {"UsD", true}, {"US", false}, {"USDD", false},
		{"U$D", false}, {"12A", false}, {"", false}, {"U\x00D", false}, {"ÜSD", false},
	} {
		if got := ValidCurrency(tc.s); got != tc.ok {
			t.Errorf("ValidCurrency(%q) = %v, want %v", tc.s, got, tc.ok)
		}
	}
	if !SameCurrency("usd", "USD") || SameCurrency("USD", "EUR") || SameCurrency("", "") {
		t.Error("SameCurrency")
	}
}

func TestInvoiceCheck(t *testing.T) {
	ok := Invoice{ID: 1, Currency: "USD", Decimals: 2, Balance: 100}
	for _, tc := range []struct {
		name string
		mod  func(*Invoice)
		ok   bool
	}{
		{"valid", func(*Invoice) {}, true},
		{"jpy", func(i *Invoice) { i.Currency, i.Decimals = "jpy", 0 }, true},
		{"no id", func(i *Invoice) { i.ID = 0 }, false},
		{"zero balance", func(i *Invoice) { i.Balance = 0 }, false},
		{"negative balance", func(i *Invoice) { i.Balance = -1 }, false},
		{"bad currency", func(i *Invoice) { i.Currency = "US" }, false},
		{"jpy with cents", func(i *Invoice) { i.Currency = "JPY" }, false},
		{"kwd with cents", func(i *Invoice) { i.Currency = "KWD" }, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			inv := ok
			tc.mod(&inv)
			err := inv.Check()
			if (err == nil) != tc.ok {
				t.Fatalf("Check() = %v, want ok=%v", err, tc.ok)
			}
			if err != nil && !errors.Is(err, ErrInvalid) {
				t.Fatalf("error %v is not ErrInvalid", err)
			}
		})
	}
}

func TestDecimalsRoundTrip(t *testing.T) {
	// The table must agree with money's formatting for every listed code.
	for code, d := range decimals {
		a := money.Amount(123456)
		got, err := money.Parse(a.Format(d), Decimals(code))
		if err != nil || got != a {
			t.Errorf("%s: round trip %v, %v", code, got, err)
		}
	}
}

func TestReadBody(t *testing.T) {
	r := httptest.NewRequest(http.MethodPost, "/", strings.NewReader("hello"))
	if b, err := ReadBody(r); err != nil || string(b) != "hello" {
		t.Fatalf("ReadBody = %q, %v", b, err)
	}
	r = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(""))
	if _, err := ReadBody(r); !errors.Is(err, ErrInvalid) {
		t.Fatalf("empty: %v", err)
	}
	r = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(strings.Repeat("x", MaxBody+1)))
	if _, err := ReadBody(r); !errors.Is(err, ErrInvalid) {
		t.Fatalf("oversized: %v", err)
	}
}
