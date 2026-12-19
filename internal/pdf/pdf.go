// Package pdf renders invoices as PDF documents.
//
// The renderer is deliberately self-contained: it takes a plain description
// of an invoice (this package's Invoice, filled by the caller from whatever
// it stores) and lays it out on A4. Western European text uses the PDF core
// fonts, which every reader has. Any other text uses an embedded font that
// covers Chinese, Japanese, Korean, Cyrillic, Greek, Vietnamese and the rest
// of the Latin alphabets; only the characters in use end up in the file.
// Scripts that need shaping, such as Arabic and Thai, are not supported.
//
// Output is deterministic: the same Invoice always yields the same bytes,
// because the document dates are taken from the invoice, not the clock.
package pdf

import (
	_ "embed"
	"fmt"
	"io"
	"strconv"
	"strings"
	"time"

	"github.com/go-pdf/fpdf"

	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
)

// Droid Sans Fallback, under the Apache License 2.0 (see font/LICENSE).
//
//go:embed font/DroidSansFallback.ttf
var fallbackFont []byte

// Translate returns a phrase in the language of the document, with its
// arguments filled in.
type Translate func(phrase string, args ...any) string

func english(phrase string, args ...any) string {
	if len(args) == 0 {
		return phrase
	}
	return fmt.Sprintf(phrase, args...)
}

// Invoice is everything printed on an invoice. Amounts are in minor units
// of Currency, which has Decimals digits after the point.
type Invoice struct {
	Number       string // as it is to be shown
	Status       string // Paid, Unpaid, Cancelled, Refunded, …
	IssuedOn     date.Date
	DueOn        date.Date
	PaidAt       time.Time // zero if unpaid
	Currency     string
	Decimals     int
	Prefix       string // printed before amounts, e.g. "$"
	Suffix       string // printed after amounts, e.g. " USD"
	Company      Party
	Client       Party
	Items        []Item
	Subtotal     money.Amount
	Tax1, Tax2   money.Amount
	Credit       money.Amount
	Total        money.Amount
	Paid         money.Amount
	Balance      money.Amount
	Tax1Name     string
	Tax2Name     string
	Tax1Rate     int64 // in 1/100000: 20000 is 20%
	Tax2Rate     int64
	TaxIncluded  bool // in the prices, rather than added to them
	Notes        string
	Transactions []Txn
}

// Party is the seller or the buyer.
type Party struct {
	Name    string
	Company string
	Address []string
	TaxID   string
	Email   string
}

// Item is an invoice line.
type Item struct {
	Description string // may span several lines
	Amount      money.Amount
}

// Txn is a payment or refund applied to the invoice.
type Txn struct {
	Date    time.Time
	Gateway string
	Ref     string
	Amount  money.Amount
}

// Page geometry, in millimetres.
const (
	pageW   = 210.0
	pageH   = 297.0
	margin  = 18.0
	bottom  = 22.0 // room for the footer
	width   = pageW - 2*margin
	right   = pageW - margin
	amountW = 40.0
	lineH   = 5.0
)

// Colours, as grey levels or RGB triples.
var (
	ink   = [3]int{33, 37, 41}
	muted = [3]int{108, 117, 125}
	rule  = [3]int{222, 226, 230}
	shade = [3]int{244, 245, 247}
)

// Render writes inv to w as a PDF document. The labels are in English
// unless t is given.
func Render(w io.Writer, inv Invoice, t Translate) error { return render(w, inv, t, true) }

func render(w io.Writer, inv Invoice, t Translate, compress bool) error {
	if inv.Decimals < 0 || inv.Decimals > 6 {
		return fmt.Errorf("pdf: unsupported number of decimals %d", inv.Decimals)
	}
	f := fpdf.New("P", "mm", "A4", "")
	if t == nil {
		t = english
	}
	r := &renderer{f: f, inv: inv, T: t, cp1252: f.UnicodeTranslatorFromDescriptor("")}

	stamp := inv.IssuedOn.Time(time.UTC)
	if inv.IssuedOn.IsZero() {
		stamp = time.Date(2000, 1, 1, 0, 0, 0, 0, time.UTC)
	}
	f.SetCreationDate(stamp)
	f.SetModificationDate(stamp)
	f.SetCatalogSort(true)
	f.SetCompression(compress)
	f.SetTitle(clean(t("Invoice %s", inv.Number)), true)
	f.SetAuthor(clean(firstNonEmpty(inv.Company.Company, inv.Company.Name)), true)
	f.SetCreator("whm", false)
	f.SetMargins(margin, margin, margin)
	f.SetAutoPageBreak(true, bottom)
	f.AliasNbPages("")
	f.SetFooterFunc(r.footer)
	f.AddPage()

	r.header()
	r.parties()
	r.items()
	r.totals()
	r.transactions()
	r.notes()

	if err := f.Output(w); err != nil {
		return fmt.Errorf("pdf: %w", err)
	}
	return nil
}

type renderer struct {
	f      *fpdf.Fpdf
	inv    Invoice
	T      Translate
	cp1252 func(string) string

	style    string
	size     float64
	embedded bool // the embedded font is in the document
	utf8     bool // the embedded font is the current one
}

func (r *renderer) font(style string, size float64, c [3]int) {
	r.style, r.size = style, size
	r.f.SetTextColor(c[0], c[1], c[2])
}

// core reports whether the core fonts have all characters of s.
func core(s string) bool {
	for _, c := range s {
		if c >= 0x7f && (c < 0xa0 || c > 0xff) && !strings.ContainsRune("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ", c) {
			return false
		}
	}
	return true
}

// clean replaces what the PDF library cannot take: broken UTF-8, and the
// characters past the 16 bits of its tables, which are mostly emoji.
func clean(s string) string {
	return strings.Map(func(c rune) rune {
		if c > 0xffff {
			return '\uFFFD'
		}
		return c
	}, strings.ToValidUTF8(s, "\uFFFD"))
}

// use selects the font that s is to be measured and drawn in.
func (r *renderer) use(s string) {
	if r.utf8 = !core(s); !r.utf8 {
		r.f.SetFont("Helvetica", r.style, r.size)
		return
	}
	if !r.embedded {
		r.f.AddUTF8FontFromBytes("fallback", "", fallbackFont)
		r.embedded = true
	}
	r.f.SetFont("fallback", "", r.size)
}

// enc encodes s for the current font.
func (r *renderer) enc(s string) string {
	if r.utf8 {
		return s
	}
	return r.cp1252(s)
}

func (r *renderer) width(s string) float64 { return r.f.GetStringWidth(r.enc(s)) }

// cell draws a box with one line of text at the current position, as
// fpdf.CellFormat does.
func (r *renderer) cell(w, h float64, s, border string, ln int, align string, fill bool) {
	s = clean(s)
	r.use(s)
	r.f.CellFormat(w, h, r.enc(s), border, ln, align, fill, 0, "")
}

// text draws a single line in a box of width w, shortened to fit.
func (r *renderer) text(w, h float64, s, align string, newline bool) {
	ln := 0
	if newline {
		ln = 2 // below, at the same x
	}
	r.cell(w, h, r.fit(s, w), "", ln, align, false)
}

// fit shortens s with an ellipsis until it fits in w.
func (r *renderer) fit(s string, w float64) string {
	s = clean(s)
	r.use(s)
	room := w - 2*r.f.GetCellMargin()
	if r.width(s) <= room {
		return s
	}
	t := []rune(s)
	for len(t) > 0 && r.width(string(t)+"…") > room {
		t = t[:len(t)-1]
	}
	return string(t) + "…"
}

// wrap splits s into lines that fit in w, in the font it leaves selected.
// Lines break after spaces and between ideographs; the library can do
// neither without losing characters.
func (r *renderer) wrap(s string, w float64) []string {
	s = clean(strings.TrimSpace(strings.ReplaceAll(s, "\r", "")))
	r.use(s)
	room := w - 2*r.f.GetCellMargin()
	var out []string
	for para := range strings.SplitSeq(s, "\n") {
		line := []rune(para)
		for {
			n, end, used := 0, 0, 0.0
			for ; n < len(line); n++ {
				used += r.width(string(line[n]))
				if used > room && n > 0 && line[n] != ' ' {
					break
				}
				if n+1 < len(line) && mayBreak(line[n], line[n+1]) {
					end = n + 1
				}
			}
			if n == len(line) {
				out = append(out, string(line))
				break
			}
			if end == 0 {
				end = n // a word longer than the line
			}
			out = append(out, strings.TrimRight(string(line[:end]), " "))
			line = line[end:]
		}
	}
	return out
}

// line draws a line that wrap made of text, in the font it was measured in.
func (r *renderer) line(w float64, s, text string, ln int) {
	r.use(text)
	r.f.CellFormat(w, lineH, r.enc(s), "", ln, "L", false, 0, "")
}

// mayBreak reports whether a line may end between a and b.
func mayBreak(a, b rune) bool {
	const cjk = 0x2e80 // where the ideographs and kana begin
	return a == ' ' || (a >= cjk || b >= cjk) && !strings.ContainsRune("，。、；：！？）》〉」』】〕”’…", b) && !strings.ContainsRune("（《〈「『【〔“‘", a)
}

func (r *renderer) hline(y float64) {
	r.f.SetDrawColor(rule[0], rule[1], rule[2])
	r.f.SetLineWidth(0.2)
	r.f.Line(margin, y, right, y)
}

// need starts a new page unless h millimetres remain on this one, and
// reports whether it did.
func (r *renderer) need(h float64) bool {
	if r.f.GetY()+h <= pageH-bottom {
		return false
	}
	r.f.AddPage()
	return true
}

func (r *renderer) header() {
	f, inv := r.f, r.inv
	top := f.GetY()

	// Seller, top left.
	f.SetXY(margin, top)
	r.font("B", 15, ink)
	r.text(110, 7, firstNonEmpty(inv.Company.Company, inv.Company.Name), "L", true)
	r.font("", 9, muted)
	for _, l := range r.partyLines(inv.Company) {
		r.text(110, 4.5, l, "L", true)
	}
	leftY := f.GetY()

	// Title and status, top right.
	f.SetXY(right-80, top)
	r.font("B", 22, ink)
	r.text(80, 9, strings.ToUpper(r.T("Invoice")), "R", true)
	r.font("", 11, muted)
	r.text(80, 6, inv.Number, "R", true)
	if inv.Status != "" {
		c := stampColour(inv.Status)
		r.font("B", 11, c)
		s := clean(strings.ToUpper(r.T(inv.Status)))
		r.use(s)
		w := r.width(s) + 8
		y := f.GetY() + 2
		f.SetDrawColor(c[0], c[1], c[2])
		f.SetLineWidth(0.6)
		f.SetXY(right-w, y)
		r.cell(w, 8, s, "1", 2, "C", false)
	}
	rightY := f.GetY()

	y := max(leftY, rightY) + 5
	r.hline(y)
	f.SetXY(margin, y+5)
}

func stampColour(status string) [3]int {
	switch strings.ToUpper(status) {
	case "PAID":
		return [3]int{25, 135, 84}
	case "UNPAID", "OVERDUE", "COLLECTIONS":
		return [3]int{204, 51, 51}
	case "REFUNDED":
		return [3]int{13, 110, 253}
	}
	return muted
}

// partyLines returns the lines printed under a party's display name
// (its company, or its name when it has none).
func (r *renderer) partyLines(p Party) []string {
	var out []string
	if p.Company != "" && p.Name != "" {
		out = append(out, p.Name)
	}
	for _, l := range p.Address {
		if l = strings.TrimSpace(l); l != "" {
			out = append(out, l)
		}
	}
	if p.TaxID != "" {
		out = append(out, r.T("Tax ID")+": "+p.TaxID)
	}
	if p.Email != "" {
		out = append(out, p.Email)
	}
	return out
}

func (r *renderer) parties() {
	f, inv := r.f, r.inv
	top := f.GetY()

	r.font("B", 8, muted)
	r.text(100, 5, strings.ToUpper(r.T("Bill to")), "L", true)
	r.font("B", 10.5, ink)
	c := inv.Client
	r.text(100, 5.5, firstNonEmpty(c.Company, c.Name), "L", true)
	r.font("", 9.5, ink)
	for _, l := range r.partyLines(c) {
		r.text(100, 4.8, l, "L", true)
	}
	leftY := f.GetY()

	f.SetXY(right-80, top)
	row := func(label, value string) {
		if value == "" {
			return
		}
		x := f.GetX()
		r.font("", 9.5, muted)
		r.text(44, 5.5, label, "R", false)
		r.font("B", 9.5, ink)
		r.text(36, 5.5, value, "R", false)
		f.SetXY(x, f.GetY()+5.5)
	}
	row(r.T("Invoice date"), inv.IssuedOn.String())
	row(r.T("Due date"), inv.DueOn.String())
	if !inv.PaidAt.IsZero() {
		row(r.T("Paid on"), inv.PaidAt.Format(time.DateOnly))
	}
	f.SetXY(margin, max(leftY, f.GetY())+8)
}

func (r *renderer) itemsHeader() {
	f := r.f
	f.SetFillColor(shade[0], shade[1], shade[2])
	r.font("B", 9, muted)
	f.SetX(margin)
	r.cell(width-amountW, 8, strings.ToUpper(r.T("Description")), "", 0, "L", true)
	r.cell(amountW, 8, strings.ToUpper(r.T("Amount")), "", 1, "R", true)
}

func (r *renderer) items() {
	f := r.f
	r.need(8 + 2*lineH)
	r.itemsHeader()
	descW := width - amountW
	for _, it := range r.inv.Items {
		r.font("", 9.5, ink)
		lines := r.wrap(it.Description, descW)
		// Keep an item on one page unless it is longer than a page.
		if h := float64(len(lines))*lineH + 3; h < (pageH-bottom-margin)/2 && r.need(h) {
			r.itemsHeader()
			r.font("", 9.5, ink)
		}
		f.SetY(f.GetY() + 1.5)
		for i, l := range lines {
			if r.need(lineH + 1.5) {
				r.itemsHeader()
				r.font("", 9.5, ink)
				f.SetY(f.GetY() + 1.5)
			}
			f.SetX(margin)
			r.line(descW, l, it.Description, 0)
			amount := ""
			if i == 0 {
				amount = r.money(it.Amount)
			}
			r.cell(amountW, lineH, amount, "", 1, "R", false)
		}
		f.SetY(f.GetY() + 1.5)
		r.hline(f.GetY())
	}
	f.SetY(f.GetY() + 4)
}

func (r *renderer) totals() {
	f, inv := r.f, r.inv
	type row struct {
		label string
		value money.Amount
		bold  bool
	}
	rows := []row{{r.T("Subtotal"), inv.Subtotal, false}}
	if inv.Tax1 != 0 {
		rows = append(rows, row{r.taxLabel(inv.Tax1Name, inv.Tax1Rate), inv.Tax1, false})
	}
	if inv.Tax2 != 0 {
		rows = append(rows, row{r.taxLabel(inv.Tax2Name, inv.Tax2Rate), inv.Tax2, false})
	}
	rows = append(rows, row{r.T("Total"), inv.Total, true})
	if inv.Credit != 0 {
		rows = append(rows, row{r.T("Paid from credit"), -inv.Credit, false})
	}
	if inv.Paid != 0 {
		rows = append(rows, row{r.T("Amount paid"), -inv.Paid, false})
	}
	rows = append(rows, row{r.T("Balance due"), inv.Balance, true})

	r.need(float64(len(rows))*6.5 + 4)
	const labelW, valueW = 54.0, amountW
	x := right - labelW - valueW
	for _, rw := range rows {
		if rw.bold {
			y := f.GetY() + 0.5
			f.SetDrawColor(ink[0], ink[1], ink[2])
			f.SetLineWidth(0.3)
			f.Line(x+10, y, right, y)
			f.SetY(y + 0.5)
		}
		style, size := "", 9.5
		if rw.bold {
			style, size = "B", 10.5
		}
		f.SetX(x)
		r.font(style, size, muted)
		if rw.bold {
			r.font(style, size, ink)
		}
		r.text(labelW, 6, rw.label, "R", false)
		r.font(style, size, ink)
		r.text(valueW, 6, r.money(rw.value), "R", false)
		f.Ln(6)
	}
	f.Ln(6)
}

func (r *renderer) taxLabel(name string, rate int64) string {
	if name == "" {
		name = r.T("Tax")
	}
	var about []string
	if rate != 0 {
		about = append(about, Rate(rate))
	}
	if r.inv.TaxIncluded {
		about = append(about, r.T("included"))
	}
	if about == nil {
		return name
	}
	return name + " (" + strings.Join(about, ", ") + ")"
}

// Rate formats a tax rate given in 1/100000 as a percentage with no
// superfluous digits: 20000 is "20%", 7125 is "7.125%".
func Rate(r int64) string {
	sign := ""
	u := uint64(r)
	if r < 0 {
		sign, u = "-", uint64(-(r+1))+1
	}
	s := fmt.Sprintf("%s%d", sign, u/1000)
	if frac := u % 1000; frac != 0 {
		s += strings.TrimRight(fmt.Sprintf(".%03d", frac), "0")
	}
	return s + "%"
}

func (r *renderer) transactions() {
	f := r.f
	cols := [...]struct {
		title string
		w     float64
		align string
	}{
		{r.T("Date"), 30, "L"}, {r.T("Payment method"), 42, "L"}, {r.T("Reference"), width - 30 - 42 - amountW, "L"}, {r.T("Amount"), amountW, "R"},
	}
	head := func() {
		r.font("B", 11, ink)
		f.SetX(margin)
		r.text(width, 7, r.T("Transactions"), "L", true)
		f.SetFillColor(shade[0], shade[1], shade[2])
		r.font("B", 9, muted)
		f.SetX(margin)
		for i, c := range cols {
			ln := 0
			if i == len(cols)-1 {
				ln = 1
			}
			r.cell(c.w, 7, strings.ToUpper(c.title), "", ln, c.align, true)
		}
	}
	r.need(7 + 7 + 6)
	head()
	if len(r.inv.Transactions) == 0 {
		r.font("I", 9.5, muted)
		f.SetX(margin)
		r.text(width, 7, r.T("No related transactions."), "C", true)
	}
	for _, t := range r.inv.Transactions {
		if r.need(6) {
			head()
		}
		r.font("", 9.5, ink)
		f.SetX(margin)
		cells := [...]string{t.Date.Format(time.DateOnly), t.Gateway, t.Ref, r.money(t.Amount)}
		if t.Date.IsZero() {
			cells[0] = ""
		}
		for i, c := range cols {
			r.text(c.w, 6, cells[i], c.align, false)
		}
		f.Ln(6)
		r.hline(f.GetY())
	}
	f.Ln(8)
}

func (r *renderer) notes() {
	if strings.TrimSpace(r.inv.Notes) == "" {
		return
	}
	f := r.f
	r.need(7 + 2*lineH)
	r.font("B", 11, ink)
	f.SetX(margin)
	r.text(width, 7, r.T("Notes"), "L", true)
	r.font("", 9.5, ink)
	for _, l := range r.wrap(r.inv.Notes, width) {
		f.SetX(margin)
		r.line(width, l, r.inv.Notes, 1)
	}
}

func (r *renderer) footer() {
	f := r.f
	defer func(style string, size float64, utf8 bool) { r.style, r.size, r.utf8 = style, size, utf8 }(r.style, r.size, r.utf8)
	f.SetY(-14)
	r.font("", 8, muted)
	f.SetX(margin)
	// The page count is left-aligned: its width is measured before the
	// {nb} alias is replaced, so right alignment would drift.
	r.cell(width/2, 5, r.T("Page %s of %s", strconv.Itoa(f.PageNo()), "{nb}"), "", 0, "L", false)
	r.text(width/2, 5, r.T("Invoice %s", r.inv.Number), "R", false)
}

// money formats a with the invoice's currency decoration and thousands
// separators: "$1,234.56 USD", "-€5.00".
func (r *renderer) money(a money.Amount) string {
	inv := r.inv
	sign := ""
	if a < 0 {
		sign = "-"
	}
	num := a.Format(inv.Decimals)
	num = strings.TrimPrefix(num, "-")
	whole, frac, hasFrac := strings.Cut(num, ".")
	var b strings.Builder
	for i, c := range whole {
		if i > 0 && (len(whole)-i)%3 == 0 {
			b.WriteByte(',')
		}
		b.WriteRune(c)
	}
	if hasFrac {
		b.WriteByte('.')
		b.WriteString(frac)
	}
	if inv.Prefix == "" && inv.Suffix == "" && inv.Currency != "" {
		return sign + b.String() + " " + inv.Currency
	}
	return sign + inv.Prefix + b.String() + inv.Suffix
}

func firstNonEmpty(s ...string) string {
	for _, v := range s {
		if v != "" {
			return v
		}
	}
	return ""
}
