package web

import (
	"embed"
	"encoding/json"
	"fmt"
	"io/fs"
	"path"
	"strings"

	"golang.org/x/text/language"
)

//go:embed locales
var localeFiles embed.FS

// The interface is written in English; a translation maps each English
// string to its own. What a translation lacks shows in English.
var (
	translations = map[string]map[string]string{}
	languages    = []languageOption{{"en", "English"}}
	langMatcher  language.Matcher
)

type languageOption struct{ Code, Name string }

func init() {
	files, err := fs.Glob(localeFiles, "locales/*.json")
	if err != nil {
		panic(err)
	}
	tags := []language.Tag{language.English}
	for _, f := range files {
		b, err := localeFiles.ReadFile(f)
		if err != nil {
			panic(err)
		}
		m := map[string]string{}
		if err := json.Unmarshal(b, &m); err != nil {
			panic(f + ": " + err.Error())
		}
		code := strings.TrimSuffix(path.Base(f), ".json")
		tags = append(tags, language.MustParse(code))
		translations[code] = m
		languages = append(languages, languageOption{code, m["English"]})
	}
	langMatcher = language.NewMatcher(tags)
}

func knownLanguage(code string) bool {
	_, ok := translations[code]
	return ok || code == "en"
}

// language picks the interface language: the visitor's explicit choice,
// then the account's, then the browser's.
func (c *reqCtx) language() string {
	if l := c.s.sessions.GetString(c, keyLang); knownLanguage(l) && l != "" {
		return l
	}
	if c.client != nil && c.client.Language != "" && knownLanguage(c.client.Language) {
		return c.client.Language
	}
	_, i := language.MatchStrings(langMatcher, c.r.Header.Get("Accept-Language"))
	return languages[i].Code
}

// T translates an interface string and fills in its arguments.
func (c *reqCtx) T(s string, args ...any) string {
	if t := translations[c.lang][s]; t != "" {
		s = t
	}
	if len(args) > 0 {
		return fmt.Sprintf(s, args...)
	}
	return s
}
