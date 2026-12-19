package web

import (
	"slices"
	"strings"
	"sync"

	"golang.org/x/text/collate"
	"golang.org/x/text/language"
	"golang.org/x/text/language/display"
)

// Codes ISO 3166 reserves for something other than a country: islands that
// belong to one, unions, and names no longer in use.
const notCountries = "AC CP CQ DG EA EU EZ FX IC SU TA UK UN"

// countries lists every country by its name in a language, in the order
// that language sorts in.
func countries(tag language.Tag) []option {
	names := display.Regions(tag)
	var out []option
	for a := 'A'; a <= 'Z'; a++ {
		for b := 'A'; b <= 'Z'; b++ {
			code := string([]rune{a, b})
			r, err := language.ParseRegion(code)
			if err == nil && r.IsCountry() && r.String() == code && r.Canonicalize() == r && !strings.Contains(notCountries, code) {
				out = append(out, option{Value: code, Label: names.Name(r)})
			}
		}
	}
	order := collate.New(tag)
	slices.SortFunc(out, func(a, b option) int { return order.CompareString(a.Label, b.Label) })
	return out
}

var (
	countriesMu sync.Mutex
	countriesIn = map[string][]option{}
)

// countryOptions is the list to choose a country from.
func countryOptions(lang string) []option {
	countriesMu.Lock()
	defer countriesMu.Unlock()
	l := countriesIn[lang]
	if l == nil {
		l = append([]option{{Label: "Please choose"}}, countries(language.Make(lang))...)
		countriesIn[lang] = l
	}
	return slices.Clone(l) // callers relabel the empty choice
}
