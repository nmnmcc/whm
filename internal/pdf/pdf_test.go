package pdf

import (
	"bytes"
	"fmt"
	"io"
	"os"
	"strings"
	"testing"
	"time"
	"unicode/utf8"

	"github.com/go-pdf/fpdf"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
)

func sample() Invoice {
	return Invoice{
		Number:   "2026-0042",
		Status:   "Paid",
		IssuedOn: date.New(2026, 12, 1),
		DueOn:    date.New(2026, 12, 15),
		PaidAt:   time.Date(2026, 12, 3, 14, 5, 0, 0, time.UTC),
		Currency: "EUR", Decimals: 2, Prefix: "€", Suffix: " EUR",
		Company: Party{Name: "Billing Dept", Company: "Hôtel Größe SARL",
			Address: []string{"12 rue de l'Église", "75001 Paris", "France"}, TaxID: "FR123", Email: "billing@example.com"},
		Client: Party{Name: "José Muñoz", Address: []string{"Calle Mayor 1", "28013 Madrid"}, Email: "jose@example.com"},
		Items: []Item{
			{Description: "Shared hosting — Pro (2026-12-01 to 2026-12-31)\nDomain: example.com", Amount: 1999},
			{Description: "Setup fee", Amount: 500},
			{Description: "Promotional discount", Amount: -250},
		},
		Subtotal: 2249, Tax1: 450, Tax2: 160, Total: 2859, Paid: 2859, Balance: 0,
		Tax1Name: "VAT", Tax1Rate: 20000, Tax2Name: "Local", Tax2Rate: 7125,
		Notes:        "Thank you for your business.\nPayment terms: 14 days.",
		Transactions: []Txn{{Date: time.Date(2026, 12, 3, 14, 5, 0, 0, time.UTC), Gateway: "Stripe", Ref: "pi_3abcdefghijklmnop", Amount: 2859}},
	}
}

func TestRender(t *testing.T) {
	var a, b bytes.Buffer
	if err := Render(&a, sample(), nil); err != nil {
		t.Fatal(err)
	}
	if !bytes.HasPrefix(a.Bytes(), []byte("%PDF-")) {
		t.Fatalf("output starts %q", a.Bytes()[:min(16, a.Len())])
	}
	if err := Render(&b, sample(), nil); err != nil {
		t.Fatal(err)
	}
	if !bytes.Equal(a.Bytes(), b.Bytes()) {
		t.Fatal("rendering is not deterministic")
	}
	if os.Getenv("PDF_OUT") != "" {
		os.WriteFile(os.Getenv("PDF_OUT"), a.Bytes(), 0o644)
	}
}

// content renders uncompressed so page text can be searched.
func content(t *testing.T, inv Invoice) string {
	t.Helper()
	var buf bytes.Buffer
	if err := render(&buf, inv, nil, false); err != nil {
		t.Fatal(err)
	}
	return buf.String()
}

func TestContent(t *testing.T) {
	s := content(t, sample())
	for _, want := range []string{
		"(INVOICE)", "(2026-0042)", "(PAID)", "(BILL TO)",
		"(Jos\xe9 Mu\xf1oz)",                                       // cp1252 é, ñ
		"(H\xf4tel Gr\xf6\xdfe SARL)",                              // ô, ö, ß
		"(Shared hosting \x97 Pro \\(2026-12-01 to 2026-12-31\\))", // em dash; ")" escaped
		"(Domain: example.com)",
		"(\x8019.99 EUR)", "(-\x802.50 EUR)", // € is 0x80
		"(VAT \\(20%\\))", "(Local \\(7.125%\\))",
		"(Balance due)", "(\x800.00 EUR)",
		"(pi_3abcdefghijklmnop)", "(2026-12-03)",
		"(Thank you for your business.)",
	} {
		if !strings.Contains(s, want) {
			t.Errorf("document lacks %q", want)
		}
	}

	// Credit is taken off the total, so it comes after it.
	inv := sample()
	inv.Credit, inv.TaxIncluded = 500, true
	s = content(t, inv)
	if total, credit := strings.Index(s, "(Total)"), strings.Index(s, "(Paid from credit)"); total < 0 || credit < total {
		t.Errorf("total at %d, credit at %d", total, credit)
	}
	if !strings.Contains(s, "(VAT \\(20%, included\\))") {
		t.Error("included tax is not marked")
	}

	inv = sample()
	inv.Tax2, inv.Credit, inv.Status, inv.PaidAt, inv.Transactions, inv.Notes = 0, 0, "Unpaid", time.Time{}, nil, ""
	s = content(t, inv)
	for _, absent := range []string{"(Local", "(Paid from credit)", "(Paid on)", "(Notes)"} {
		if strings.Contains(s, absent) {
			t.Errorf("document has %q", absent)
		}
	}
	for _, want := range []string{"(UNPAID)", "(No related transactions.)"} {
		if !strings.Contains(s, want) {
			t.Errorf("document lacks %q", want)
		}
	}
}

func TestPaginates(t *testing.T) {
	inv := sample()
	inv.Items = nil
	for i := range 120 {
		desc := fmt.Sprintf("Item %d", i)
		if i%7 == 0 {
			desc += "\n" + strings.Repeat("A long description that wraps across the column. ", 6)
		}
		inv.Items = append(inv.Items, Item{Description: desc, Amount: money.Amount(i * 1001)})
	}
	for i := range 60 {
		inv.Transactions = append(inv.Transactions, Txn{Date: time.Unix(int64(i)*86400, 0).UTC(), Gateway: "PayPal", Ref: fmt.Sprint("CAP", i), Amount: 1})
	}
	inv.Notes = strings.Repeat("Note line.\n", 80)
	s := content(t, inv)
	pages := strings.Count(s, "/Type /Page\n")
	if pages < 4 {
		t.Fatalf("%d pages, want several", pages)
	}
	if !strings.Contains(s, fmt.Sprintf("(Page %d of %d)", pages, pages)) {
		t.Errorf("last page footer missing for %d pages", pages)
	}
	// The items header is repeated on every page the table spans.
	if n := strings.Count(s, "(DESCRIPTION)"); n < 2 {
		t.Errorf("items header printed %d times", n)
	}
	var buf bytes.Buffer
	if err := Render(&buf, inv, nil); err != nil || !bytes.HasPrefix(buf.Bytes(), []byte("%PDF")) {
		t.Fatalf("compressed render: %v", err)
	}
}

func TestEdgeCases(t *testing.T) {
	for name, inv := range map[string]Invoice{
		"empty":         {},
		"zero decimals": {Number: "1", Currency: "JPY", Decimals: 0, Items: []Item{{Description: "", Amount: 1234567}}, Total: 1234567},
		"huge":          {Number: strings.Repeat("9", 300), Items: []Item{{Description: strings.Repeat("x", 5000), Amount: money.Amount(1<<63 - 1)}}},
		"not in fonts":  {Number: "🚀", Client: Party{Name: "\U00010000 🚀 ไทย \xff"}, Items: []Item{{Description: strings.Repeat("🚀", 200), Amount: 1}}, Notes: "\xe5"},
		"non-latin":     {Number: "Ж-1", Client: Party{Name: "山田太郎"}, Items: []Item{{Description: "Хостинг", Amount: 1}}},
	} {
		t.Run(name, func(t *testing.T) {
			var buf bytes.Buffer
			if err := Render(&buf, inv, nil); err != nil {
				t.Fatal(err)
			}
		})
	}
	if err := Render(&bytes.Buffer{}, Invoice{Decimals: 7}, nil); err == nil {
		t.Fatal("7 decimals accepted")
	}
}

// utf16 is how text in the embedded font appears in a document.
func utf16(s string) string {
	var b strings.Builder
	for _, c := range s {
		b.Write([]byte{byte(c >> 8), byte(c)})
	}
	return b.String()
}

func TestOtherAlphabets(t *testing.T) {
	inv := sample()
	inv.Client.Name, inv.Client.Company = "张三", "Żółw Sp. z o.o."
	inv.Items = []Item{{Description: "虚拟主机（2026-12-01 至 2026-12-31）", Amount: 100}}
	inv.Prefix, inv.Suffix = "₹", ""
	s := content(t, inv)
	for _, want := range []string{"张三", "Żółw Sp. z o.o.", "虚拟主机", "₹1.00"} {
		if !strings.Contains(s, utf16(want)) {
			t.Errorf("document lacks %q", want)
		}
	}
	// Text the core fonts have stays in them, and costs no embedded font.
	if !strings.Contains(s, "(INVOICE)") {
		t.Error("the title left the core fonts")
	}
	if strings.Contains(content(t, sample()), "FontFile2") {
		t.Error("a Western European invoice embeds a font")
	}
}

func TestWrap(t *testing.T) {
	f := fpdf.New("P", "mm", "A4", "")
	f.AddPage()
	r := &renderer{f: f, cp1252: f.UnicodeTranslatorFromDescriptor(""), size: 10}
	const w = 60.0
	for _, s := range []string{
		strings.Repeat("several words of Latin text ", 9),
		strings.Repeat("这一段文字没有空格，换行时不能丢字。", 9),
		strings.Repeat("混合 mixed 文字 text，", 12),
		strings.Repeat("x", 300),
		"first\n\nthird",
	} {
		lines := r.wrap(s, w)
		if got, want := strings.Join(strings.Fields(strings.Join(lines, " ")), ""), strings.Join(strings.Fields(s), ""); got != want {
			t.Errorf("wrapping changed the text:\n got %s\nwant %s", got, want)
		}
		for _, l := range lines {
			if r.width(l) > w {
				t.Errorf("%q is wider than the column", l)
			}
			if c, _ := utf8.DecodeRuneInString(l); strings.ContainsRune("，。", c) {
				t.Errorf("%q starts with a closing mark", l)
			}
		}
	}
	if n := len(r.wrap("first\n\nthird", w)); n != 3 {
		t.Errorf("three lines became %d", n)
	}
}

func BenchmarkRender(b *testing.B) {
	for name, client := range map[string]string{"latin": "José Muñoz", "chinese": "张三"} {
		inv := sample()
		inv.Client.Name = client
		b.Run(name, func(b *testing.B) {
			for b.Loop() {
				if err := Render(io.Discard, inv, nil); err != nil {
					b.Fatal(err)
				}
			}
		})
	}
}

func TestMoney(t *testing.T) {
	for _, tc := range []struct {
		a              money.Amount
		dec            int
		prefix, suffix string
		cur            string
		want           string
	}{
		{123456789, 2, "$", " USD", "USD", "$1,234,567.89 USD"},
		{-5, 2, "$", "", "USD", "-$0.05"},
		{100, 2, "", "", "USD", "1.00 USD"},
		{1234567, 0, "¥", "", "JPY", "¥1,234,567"},
		{999, 0, "", "", "", "999"},
		{-1234567, 3, "", " KWD", "KWD", "-1,234.567 KWD"},
	} {
		r := &renderer{inv: Invoice{Decimals: tc.dec, Prefix: tc.prefix, Suffix: tc.suffix, Currency: tc.cur}}
		if got := r.money(tc.a); got != tc.want {
			t.Errorf("money(%d) = %q, want %q", tc.a, got, tc.want)
		}
	}
}

func TestRate(t *testing.T) {
	for r, want := range map[int64]string{
		20000: "20%", 7125: "7.125%", 7500: "7.5%", 100: "0.1%", 1: "0.001%", 0: "0%",
		100000: "100%", 19600: "19.6%", -5000: "-5%",
	} {
		if got := Rate(r); got != want {
			t.Errorf("Rate(%d) = %q, want %q", r, got, want)
		}
	}
}
