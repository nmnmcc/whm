package banktransfer

import (
	"context"
	"errors"
	"strings"
	"testing"

	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/plugin"
)

var _ gateway.Gateway = (*Gateway)(nil)

func TestCheckout(t *testing.T) {
	inv := gateway.Invoice{ID: 42, Number: "INV-0042", Currency: "eur", Decimals: 2, Balance: 123456}
	for _, tc := range []struct {
		name   string
		instr  string
		inv    func(*gateway.Invoice)
		want   []string
		reject []string
		err    error
	}{
		{
			name:  "plain",
			instr: "Bank: Example\r\nIBAN: DE00 1234\nBIC: EXAMPLE",
			want: []string{"Bank: Example<br>IBAN: DE00 1234<br>BIC: EXAMPLE",
				"<dd>INV-0042</dd>", "<dd>1234.56 EUR</dd>"},
		},
		{
			name:   "escapes markup",
			instr:  `<script>alert(1)</script> & "x"`,
			want:   []string{"&lt;script&gt;alert(1)&lt;/script&gt; &amp; &#34;x&#34;"},
			reject: []string{"<script>"},
		},
		{
			name:   "escapes reference",
			instr:  "pay",
			inv:    func(i *gateway.Invoice) { i.Number = `<b onmouseover="x">` },
			want:   []string{"&lt;b onmouseover=&#34;x&#34;&gt;"},
			reject: []string{"<b "},
		},
		{
			name:  "id when unnumbered, zero-decimal currency",
			instr: "pay",
			inv:   func(i *gateway.Invoice) { i.Number, i.Currency, i.Decimals, i.Balance = "", "JPY", 0, 5000 },
			want:  []string{"<dd>42</dd>", "<dd>5000 JPY</dd>"},
		},
		{
			name: "invalid invoice",
			inv:  func(i *gateway.Invoice) { i.Balance = 0 },
			err:  gateway.ErrInvalid,
		},
	} {
		t.Run(tc.name, func(t *testing.T) {
			in := inv
			if tc.inv != nil {
				tc.inv(&in)
			}
			co, err := New().Checkout(context.Background(), plugin.Config{"instructions": tc.instr}, in)
			if tc.err != nil {
				if !errors.Is(err, tc.err) {
					t.Fatalf("err = %v, want %v", err, tc.err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if co.RedirectURL != "" {
				t.Errorf("RedirectURL = %q", co.RedirectURL)
			}
			for _, w := range tc.want {
				if !strings.Contains(co.HTML, w) {
					t.Errorf("HTML lacks %q:\n%s", w, co.HTML)
				}
			}
			for _, r := range tc.reject {
				if strings.Contains(co.HTML, r) {
					t.Errorf("HTML contains %q:\n%s", r, co.HTML)
				}
			}
		})
	}
}

func TestFields(t *testing.T) {
	g := New()
	if g.Name() != "banktransfer" || g.Label() == "" {
		t.Fatal("identity")
	}
	if _, err := plugin.Validate(g.Fields(), plugin.Config{}); err == nil {
		t.Fatal("instructions should be required")
	}
}
