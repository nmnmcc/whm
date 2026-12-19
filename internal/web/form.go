package web

import (
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/nmnmcc/whm/internal/billing"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/date"
	"github.com/nmnmcc/whm/internal/money"
	"github.com/nmnmcc/whm/internal/plugin"
	"github.com/nmnmcc/whm/internal/store"
)

// A form is declared once, as a list of fields bound to variables. The
// declaration serves both directions: values flow from the variables into
// the page when it is shown, and from the request into the variables when
// it is submitted. A rejected form shows what the user typed, with the
// complaint next to the field.
//
//	f := c.form("Save")
//	f.Text("name", "Name", &p.Name).Req()
//	f.Bool("hidden", "Hidden", &p.Hidden)
//	if f.Valid() {
//		... store p and redirect
//	}
//	return c.showForm("Product", f)
type form struct {
	c      *reqCtx
	Action string // empty posts to the page itself
	Submit string // button label
	Delete string // path of a delete action, if there is one
	Intro  string
	Fields []*field
	Error  string // about the form as a whole
}

type option struct {
	Value, Label string
	On           bool
}

// chosenOption is the option to start with: the one that is on, or else
// the first.
func chosenOption(opts []option) int {
	return max(0, slices.IndexFunc(opts, func(o option) bool { return o.On }))
}

type field struct {
	Name, Label, Help string
	Kind              string // input type, or section, select, checks, textarea, grid
	Value             string
	On                bool
	Options           []option
	Required          bool
	Auto              string // autocomplete hint
	Error             string
	Grid              *grid

	set func(vals []string) error // reads submitted values
}

func (c *reqCtx) form(submit string) *form { return &form{c: c, Submit: submit} }

// add registers a field. get gives its current value; set stores a
// submitted one.
func (f *form) add(kind, name, label, value string, set func(string) error) *field {
	fd := &field{Name: name, Label: label, Kind: kind, Value: value}
	fd.set = func(vals []string) error {
		v := ""
		if len(vals) > 0 {
			v = vals[0]
		}
		if kind != "password" {
			v = strings.TrimSpace(v)
			fd.Value = v
		}
		if fd.Required && v == "" {
			return errors.New("This field is required.") //nolint:staticcheck // shown to the user as a sentence
		}
		return set(v)
	}
	f.Fields = append(f.Fields, fd)
	return fd
}

// Req marks a field as required.
func (fd *field) Req() *field { fd.Required = true; return fd }

// Hint adds an explanation.
func (fd *field) Hint(s string) *field { fd.Help = s; return fd }

// Complete sets the autocomplete hint browsers and password managers use.
func (fd *field) Complete(s string) *field { fd.Auto = s; return fd }

// then runs fn once the field has accepted a submitted value, to derive
// others from it.
func (fd *field) then(fn func()) *field {
	set := fd.set
	fd.set = func(vals []string) error {
		if err := set(vals); err != nil {
			return err
		}
		fn()
		return nil
	}
	return fd
}

// Section starts a titled group of fields.
func (f *form) Section(title string) {
	f.Fields = append(f.Fields, &field{Kind: "section", Label: title})
}

// Note shows a value that cannot be edited here.
func (f *form) Note(label, value string) {
	f.Fields = append(f.Fields, &field{Kind: "note", Label: label, Value: value})
}

func (f *form) Text(name, label string, v *string) *field {
	return f.add("text", name, label, *v, func(s string) error { *v = s; return nil })
}

func (f *form) Email(name, label string, v *string) *field {
	fd := f.Text(name, label, v)
	fd.Kind = "email"
	return fd
}

// Password never shows its current value.
func (f *form) Password(name, label string, v *string) *field {
	return f.add("password", name, label, "", func(s string) error { *v = s; return nil })
}

func (f *form) Area(name, label string, v *string) *field {
	return f.add("textarea", name, label, *v, func(s string) error {
		*v = strings.ReplaceAll(s, "\r\n", "\n")
		return nil
	})
}

func (f *form) Bool(name, label string, v *bool) *field {
	fd := &field{Name: name, Label: label, Kind: "checkbox", On: *v}
	fd.set = func(vals []string) error {
		*v = len(vals) > 0
		fd.On = *v
		return nil
	}
	f.Fields = append(f.Fields, fd)
	return fd
}

type integer interface {
	~int | ~int16 | ~int32 | ~int64
}

// number adds a whole-number field. It is a function because methods
// cannot have type parameters.
func number[T integer](f *form, name, label string, v *T) *field {
	return f.add("number", name, label, fmt.Sprint(*v), func(s string) error {
		if s == "" {
			*v = 0
			return nil
		}
		n, err := strconv.ParseInt(s, 10, 64)
		if err != nil || int64(T(n)) != n {
			return errors.New("Please enter a whole number.") //nolint:staticcheck // shown to the user as a sentence
		}
		*v = T(n)
		return nil
	})
}

// OptNumber is a number that may be left empty.
func (f *form) OptNumber(name, label string, v **int32) *field {
	cur := ""
	if *v != nil {
		cur = fmt.Sprint(**v)
	}
	return f.add("number", name, label, cur, func(s string) error {
		if s == "" {
			*v = nil
			return nil
		}
		n, err := strconv.ParseInt(s, 10, 32)
		if err != nil {
			return errors.New("Please enter a whole number.") //nolint:staticcheck // shown to the user as a sentence
		}
		n32 := int32(n)
		*v = &n32
		return nil
	})
}

// Money is an amount in a currency with the given decimals.
func (f *form) Money(name, label string, v *money.Amount, decimals int) *field {
	cur := ""
	if *v != 0 {
		cur = v.Format(decimals)
	}
	fd := f.add("text", name, label, cur, func(s string) error {
		if s == "" {
			*v = 0
			return nil
		}
		a, err := money.Parse(s, decimals)
		if err != nil {
			return errors.New("Please enter an amount, such as 12.50.") //nolint:staticcheck // shown to the user as a sentence
		}
		*v = a
		return nil
	})
	return fd
}

// percent is a rate stored in 1/100000 and shown in percent.
func percent[T integer](f *form, name, label string, v *T) *field {
	return f.add("text", name, label, formatRate(int64(*v)), func(s string) error {
		a, err := money.Parse(strings.TrimSuffix(s, "%"), 3)
		if err != nil || int64(T(a)) != int64(a) {
			return errors.New("Please enter a percentage, such as 19 or 7.5.") //nolint:staticcheck // shown to the user as a sentence
		}
		*v = T(a)
		return nil
	})
}

// rateOrAmount edits a number that is a percentage or an amount of money
// depending on earlier fields. scale tells which, and the decimals of the
// amount; it is asked again when the form is submitted.
func (f *form) rateOrAmount(name, label string, v *int64, scale func() (decimals int, rate bool)) *field {
	decimals, rate := scale()
	cur := money.Amount(*v).Format(decimals)
	if rate {
		cur = formatRate(*v)
	}
	return f.add("text", name, label, cur, func(s string) error {
		decimals, rate := scale()
		if rate {
			decimals = 3
		}
		a, err := money.Parse(strings.TrimSuffix(s, "%"), decimals)
		if s != "" && err != nil || a < 0 || rate && a > billing.RateScale {
			return errCheckAmounts
		}
		*v = int64(a)
		return nil
	})
}

func formatRate(r int64) string {
	s := money.Amount(r).Format(3)
	return strings.TrimSuffix(strings.TrimRight(s, "0"), ".")
}

func (f *form) Date(name, label string, v *date.Date) *field {
	cur := ""
	if !v.IsZero() {
		cur = v.String()
	}
	return f.add("date", name, label, cur, func(s string) error {
		if s == "" {
			*v = date.Date{}
			return nil
		}
		d, err := date.Parse(s)
		if err != nil {
			return errors.New("Please enter a date as YYYY-MM-DD.") //nolint:staticcheck // shown to the user as a sentence
		}
		*v = d
		return nil
	})
}

const inputTime = "2006-01-02T15:04"

// Time is a moment in the operator's time zone; nil when left empty.
func (f *form) Time(name, label string, v **time.Time) *field {
	loc := f.c.s.core.Location()
	cur := ""
	if *v != nil && !(*v).IsZero() {
		cur = (*v).In(loc).Format(inputTime)
	}
	return f.add("datetime-local", name, label, cur, func(s string) error {
		if s == "" {
			*v = nil
			return nil
		}
		t, err := time.ParseInLocation(inputTime, s, loc)
		if err != nil {
			return errors.New("Please enter a date and time.") //nolint:staticcheck // shown to the user as a sentence
		}
		*v = &t
		return nil
	})
}

// Moment is a Time that is always set; left empty it stays as it was.
func (f *form) Moment(name, label string, v *time.Time) *field {
	p := v
	fd := f.Time(name, label, &p)
	set := fd.set
	fd.set = func(vals []string) error {
		if err := set(vals); err != nil || p == nil {
			return err
		}
		*v = *p
		return nil
	}
	return fd
}

// Select offers a fixed set of choices and accepts nothing else.
func (f *form) Select(name, label string, v *string, opts []option) *field {
	fd := f.add("select", name, label, *v, func(s string) error {
		if !slices.ContainsFunc(opts, func(o option) bool { return o.Value == s }) {
			return errors.New("Please choose one of the options.") //nolint:staticcheck // shown to the user as a sentence
		}
		*v = s
		return nil
	})
	fd.Options = opts
	return fd
}

// Ref selects a row by ID; 0 means none.
func (f *form) Ref(name, label string, v *int64, opts []option) *field {
	cur := ""
	if *v != 0 {
		cur = strconv.FormatInt(*v, 10)
	}
	s := cur
	fd := f.Select(name, label, &s, opts)
	set := fd.set
	fd.set = func(vals []string) error {
		if err := set(vals); err != nil {
			return err
		}
		*v = 0
		if s != "" {
			*v, _ = strconv.ParseInt(s, 10, 64) // one of our own options
		}
		return nil
	}
	return fd
}

// OptRef is Ref for a nullable column.
func (f *form) OptRef(name, label string, v **int64, opts []option) *field {
	var id int64
	if *v != nil {
		id = **v
	}
	fd := f.Ref(name, label, &id, opts)
	set := fd.set
	fd.set = func(vals []string) error {
		if err := set(vals); err != nil {
			return err
		}
		*v = nil
		if id != 0 {
			*v = &id
		}
		return nil
	}
	return fd
}

// Checks selects any number of fixed choices.
func (f *form) Checks(name, label string, v *[]string, opts []option) *field {
	fd := &field{Name: name, Label: label, Kind: "checks", Options: slices.Clone(opts)}
	mark := func() {
		for i := range fd.Options {
			fd.Options[i].On = slices.Contains(*v, fd.Options[i].Value)
		}
	}
	mark()
	fd.set = func(vals []string) error {
		out := []string{}
		for _, o := range opts {
			if slices.Contains(vals, o.Value) {
				out = append(out, o.Value)
			}
		}
		*v = out
		mark()
		return nil
	}
	f.Fields = append(f.Fields, fd)
	return fd
}

// Refs selects any number of rows by ID.
func (f *form) Refs(name, label string, v *[]int64, opts []option) *field {
	cur := make([]string, len(*v))
	for i, id := range *v {
		cur[i] = strconv.FormatInt(id, 10)
	}
	fd := f.Checks(name, label, &cur, opts)
	set := fd.set
	fd.set = func(vals []string) error {
		err := set(vals)
		*v = []int64{}
		for _, s := range cur {
			id, _ := strconv.ParseInt(s, 10, 64) // one of our own options
			*v = append(*v, id)
		}
		return err
	}
	return fd
}

// Lines edits a list of strings, one per line.
func (f *form) Lines(name, label string, v *[]string) *field {
	return f.add("textarea", name, label, strings.Join(*v, "\n"), func(s string) error {
		*v = strings.Fields(s)
		return nil
	})
}

// Plugin adds the settings a module, registrar or gateway describes.
func (f *form) Plugin(prefix string, fields []plugin.Field, cfg plugin.Config) {
	for _, pf := range fields {
		name, v := prefix+pf.Key, cfg[pf.Key]
		if v == "" {
			v = pf.Default
		}
		store := func(s string) error { cfg[pf.Key] = s; return nil }
		var fd *field
		switch pf.Kind {
		case plugin.Bool:
			on := cfg.Bool(pf.Key)
			fd = f.Bool(name, pf.Label, &on)
			set := fd.set
			fd.set = func(vals []string) error {
				err := set(vals)
				cfg[pf.Key] = ""
				if on {
					cfg[pf.Key] = "1"
				}
				return err
			}
		case plugin.Password:
			fd = f.add("password", name, pf.Label, "", store)
			fd.Help = "Leave empty to keep the current value."
		case plugin.TextArea:
			fd = f.add("textarea", name, pf.Label, v, store)
		case plugin.Number:
			fd = f.add("number", name, pf.Label, v, store)
		case plugin.Select:
			fd = f.add("select", name, pf.Label, v, func(s string) error {
				if s != "" && !slices.Contains(pf.Options, s) {
					return errors.New("Please choose one of the options.") //nolint:staticcheck // shown to the user as a sentence
				}
				return store(s)
			})
			for _, o := range pf.Options {
				fd.Options = append(fd.Options, option{Value: o, Label: o})
			}
		default:
			fd = f.add("text", name, pf.Label, v, store)
		}
		if pf.Description != "" {
			fd.Help = strings.TrimSpace(pf.Description + " " + fd.Help)
		}
	}
}

// grid is a field with several inputs per row.
type grid struct {
	Cols []string
	Rows []gridRow
}

type gridRow struct {
	Label  string
	ID     int64  // of the record the row edits; 0 for a new one
	IDName string // field that carries ID along
	Cells  []gridCell
}

type gridCell struct {
	Name, Kind, Value string // Kind is text, decimal or checkbox
	On                bool
	Error             string
}

func decimalCell(name, value string) gridCell {
	return gridCell{Name: name, Kind: "decimal", Value: value}
}

// amount reads a submitted cell; ok is false when it was left empty.
func (l *gridCell) amount(r *http.Request, decimals int) (a money.Amount, ok bool, err error) {
	l.Value, l.Error = strings.TrimSpace(r.PostFormValue(l.Name)), ""
	if l.Value == "" {
		return 0, false, nil
	}
	if a, err = money.Parse(l.Value, decimals); err != nil {
		l.Error = "Please enter an amount, such as 12.50."
	}
	return a, true, err
}

func (l *gridCell) text(r *http.Request) string {
	l.Value = strings.TrimSpace(r.PostFormValue(l.Name))
	return l.Value
}

func (l *gridCell) checked(r *http.Request) bool {
	l.On = r.PostFormValue(l.Name) != ""
	return l.On
}

func (f *form) grid(name, label string, g *grid, set func(r *http.Request) error) *field {
	fd := &field{Name: name, Label: label, Kind: "grid", Grid: g}
	fd.set = func([]string) error { return set(f.c.r) }
	f.Fields = append(f.Fields, fd)
	return fd
}

var errCheckAmounts = errors.New("Please check the amounts.") //nolint:staticcheck // shown to the user as a sentence

var sellableCycles = []billing.Cycle{billing.OneTime, billing.Monthly, billing.Quarterly, billing.SemiAnnually,
	billing.Annually, billing.Biennially, billing.Triennially}

// Prices edits a price list over every currency and cycle. A cycle left
// empty is not for sale.
func (f *form) Prices(name, label string, v *[]store.Price) *field {
	type key struct {
		cur   string
		cycle billing.Cycle
	}
	have := map[key]store.Price{}
	for _, p := range *v {
		have[key{p.Currency, p.Cycle}] = p
	}
	g := &grid{Cols: []string{"Price", "Setup fee"}}
	for _, cur := range f.c.currencies() {
		for _, cy := range sellableCycles {
			base := fmt.Sprintf("%s_%s_%s", name, cur.Code, cy)
			var price, setup string
			if p, ok := have[key{cur.Code, cy}]; ok {
				price = p.Price.Format(int(cur.Decimals))
				if p.SetupFee != 0 {
					setup = p.SetupFee.Format(int(cur.Decimals))
				}
			}
			g.Rows = append(g.Rows, gridRow{Label: cur.Code + " " + f.c.T(cy.Label()),
				Cells: []gridCell{decimalCell(base, price), decimalCell(base+"_setup", setup)}})
		}
	}
	return f.grid(name, label, g, func(r *http.Request) error {
		var out []store.Price
		var errs []error
		i := 0
		for _, cur := range f.c.currencies() {
			for _, cy := range sellableCycles {
				cells := g.Rows[i].Cells
				i++
				price, sold, err1 := cells[0].amount(r, int(cur.Decimals))
				setup, _, err2 := cells[1].amount(r, int(cur.Decimals))
				errs = append(errs, err1, err2)
				if price < 0 || setup < 0 {
					errs = append(errs, errCheckAmounts)
				}
				if sold {
					out = append(out, store.Price{Currency: cur.Code, Cycle: cy, Price: price, SetupFee: setup})
				}
			}
		}
		if errors.Join(errs...) != nil {
			return errCheckAmounts
		}
		*v = out
		return nil
	})
}

const maxDomainYears = 10

// TLDPrices edits registration, transfer and renewal prices per period.
func (f *form) TLDPrices(name, label string, v *[]store.TLDPrice) *field {
	g := &grid{Cols: []string{"Register", "Transfer", "Renew"}}
	for _, cur := range f.c.currencies() {
		for y := int16(1); y <= maxDomainYears; y++ {
			base := fmt.Sprintf("%s_%s_%d_", name, cur.Code, y)
			row := gridRow{Label: cur.Code + " " + f.c.T("%d year(s)", y),
				Cells: []gridCell{decimalCell(base+"register", ""), decimalCell(base+"transfer", ""), decimalCell(base+"renew", "")}}
			for _, p := range *v {
				if p.Currency != cur.Code || p.Years != y {
					continue
				}
				for i, a := range []*money.Amount{p.Register, p.Transfer, p.Renew} {
					if a != nil {
						row.Cells[i].Value = a.Format(int(cur.Decimals))
					}
				}
			}
			g.Rows = append(g.Rows, row)
		}
	}
	return f.grid(name, label, g, func(r *http.Request) error {
		var out []store.TLDPrice
		var errs []error
		i := 0
		for _, cur := range f.c.currencies() {
			for y := int16(1); y <= maxDomainYears; y++ {
				p := store.TLDPrice{Currency: cur.Code, Years: y}
				sold := false
				for j, dst := range []**money.Amount{&p.Register, &p.Transfer, &p.Renew} {
					a, ok, err := g.Rows[i].Cells[j].amount(r, int(cur.Decimals))
					errs = append(errs, err)
					if a < 0 {
						errs = append(errs, errCheckAmounts)
					}
					if ok {
						*dst, sold = &a, true
					}
				}
				i++
				if sold {
					out = append(out, p)
				}
			}
		}
		if errors.Join(errs...) != nil {
			return errCheckAmounts
		}
		*v = out
		return nil
	})
}

// blankRows is how many empty rows a list of lines offers for new ones.
const blankRows = 5

// lineRows gives the number of rows a form of lines has: the saved ones and
// some blanks, or as many as were submitted.
func (f *form) lineRows(name string, saved int) int {
	if f.c.post() {
		n, _ := strconv.Atoi(f.c.r.PostFormValue(name + "_rows"))
		return min(max(n, 0), 500)
	}
	return saved + blankRows
}

// InvoiceLines edits the lines of an invoice. Clearing a description
// deletes the line.
func (f *form) InvoiceLines(name string, v *[]store.InvoiceItem, decimals int) *field {
	g := &grid{Cols: []string{"Description", "Amount", "Taxed"}}
	for i := range f.lineRows(name, len(*v)) {
		base := fmt.Sprintf("%s_%d_", name, i)
		row := gridRow{IDName: base + "id", Cells: []gridCell{{Name: base + "text", Kind: "text"}, decimalCell(base+"amount", ""), {Name: base + "taxed", Kind: "checkbox", On: true}}}
		if i < len(*v) {
			it := (*v)[i]
			row.ID, row.Cells[0].Value, row.Cells[1].Value, row.Cells[2].On = it.ID, it.Description, it.Amount.Format(decimals), it.Taxable
		}
		g.Rows = append(g.Rows, row)
	}
	fd := f.grid(name, "Lines", g, func(r *http.Request) error {
		var out []store.InvoiceItem
		var errs []error
		for i := range g.Rows {
			row := &g.Rows[i]
			row.ID, _ = strconv.ParseInt(r.PostFormValue(row.IDName), 10, 64) // 0 when it is a new line
			it := store.InvoiceItem{ID: row.ID, Description: row.Cells[0].text(r), Taxable: row.Cells[2].checked(r)}
			var err error
			it.Amount, _, err = row.Cells[1].amount(r, decimals)
			errs = append(errs, err)
			if it.Description != "" || it.ID != 0 {
				out = append(out, it)
			}
		}
		if errors.Join(errs...) != nil {
			return errCheckAmounts
		}
		*v = out
		return nil
	})
	return fd.Hint("Clear a description to delete the line. Save to get more empty lines.")
}

// QuoteLines edits the lines of a quote.
func (f *form) QuoteLines(name string, v *[]store.QuoteItem, decimals int) *field {
	g := &grid{Cols: []string{"Description", "Quantity", "Unit price", "Discount %", "Taxed"}}
	for i := range f.lineRows(name, len(*v)) {
		base := fmt.Sprintf("%s_%d_", name, i)
		row := gridRow{Cells: []gridCell{{Name: base + "text", Kind: "text"}, decimalCell(base+"quantity", "1"), decimalCell(base+"price", ""),
			decimalCell(base+"discount", ""), {Name: base + "taxed", Kind: "checkbox", On: true}}}
		if i < len(*v) {
			it := (*v)[i]
			row.Cells[0].Value, row.Cells[1].Value, row.Cells[2].Value = it.Description, fmt.Sprint(it.Quantity), it.UnitPrice.Format(decimals)
			if it.Discount != 0 {
				row.Cells[3].Value = formatRate(int64(it.Discount))
			}
			row.Cells[4].On = it.Taxable
		}
		g.Rows = append(g.Rows, row)
	}
	fd := f.grid(name, "Lines", g, func(r *http.Request) error {
		var out []store.QuoteItem
		var errs []error
		for i := range g.Rows {
			row := &g.Rows[i]
			qty, _, err1 := row.Cells[1].amount(r, 0)
			price, _, err2 := row.Cells[2].amount(r, decimals)
			off, _, err3 := row.Cells[3].amount(r, 3)
			errs = append(errs, err1, err2, err3)
			it := store.QuoteItem{Description: row.Cells[0].text(r), Quantity: int32(min(qty, 1e6)), UnitPrice: price,
				Discount: int32(min(off, billing.RateScale+1)), Taxable: row.Cells[4].checked(r), Sort: int32(i)}
			if it.Description != "" {
				out = append(out, it)
			}
		}
		if errors.Join(errs...) != nil {
			return errCheckAmounts
		}
		*v = out
		return nil
	})
	return fd.Hint("Clear a description to delete the line. Save to get more empty lines.")
}

// Valid reports whether the form was submitted and every field accepted
// its value, storing the values in the bound variables on the way.
func (f *form) Valid() bool {
	if !f.c.post() {
		return false
	}
	if err := f.c.r.ParseForm(); err != nil {
		f.Error = "The form could not be read."
		return false
	}
	ok := true
	for _, fd := range f.Fields {
		if fd.set == nil {
			continue
		}
		if err := fd.set(f.c.r.PostForm[fd.Name]); err != nil {
			fd.Error, ok = err.Error(), false
		}
	}
	return ok
}

// Reject puts an error meant for the user on the form and reports whether
// it did; other errors are the caller's to return.
func (f *form) Reject(err error) bool {
	var ue *core.UserError
	if !errors.As(err, &ue) {
		return false
	}
	f.Error = sentence(ue.Msg)
	f.c.status = http.StatusUnprocessableEntity
	return true
}

// choices turns plain values into options labelled with themselves.
func choices(vals ...string) []option {
	out := make([]option, len(vals))
	for i, v := range vals {
		out[i] = option{Value: v, Label: humanise(v)}
	}
	return out
}

// humanise turns an identifier such as "in_progress" into "In progress".
func humanise(s string) string { return sentence(strings.NewReplacer("_", " ", ".", " ").Replace(s)) }

// refOptions turns rows into options; none, if set, adds an empty choice.
func refOptions[T any](rows []T, none string, f func(T) (int64, string)) []option {
	var out []option
	if none != "" {
		out = append(out, option{Label: none})
	}
	for _, r := range rows {
		id, label := f(r)
		out = append(out, option{Value: strconv.FormatInt(id, 10), Label: label})
	}
	return out
}

func cycleOptions(cycles ...billing.Cycle) []option {
	out := make([]option, len(cycles))
	for i, c := range cycles {
		out[i] = option{Value: string(c), Label: c.Label()}
	}
	return out
}
