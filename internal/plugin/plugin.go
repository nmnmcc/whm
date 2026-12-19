// Package plugin defines what every pluggable integration (provisioning
// module, domain registrar, payment gateway) shares: a description of its
// settings, so the admin area can render a form for it without knowing it.
package plugin

import (
	"fmt"
	"strconv"
)

// FieldKind tells the admin UI how to render and store a setting.
type FieldKind string

const (
	Text     FieldKind = "text"
	Password FieldKind = "password" // stored sealed, never echoed back
	Bool     FieldKind = "bool"
	Number   FieldKind = "number"
	Select   FieldKind = "select"
	TextArea FieldKind = "textarea"
)

// Field describes one configuration value.
type Field struct {
	Key         string
	Label       string
	Kind        FieldKind
	Options     []string // for Select
	Default     string
	Description string
	Required    bool
}

// Config is a plugin's configuration as key/value strings.
type Config map[string]string

// Bool reads a boolean field ("1", "true", "on" are true).
func (c Config) Bool(k string) bool {
	switch c[k] {
	case "1", "true", "on", "yes":
		return true
	}
	return false
}

// Int reads an integer field, returning def when unset or malformed.
func (c Config) Int(k string, def int) int {
	if n, err := strconv.Atoi(c[k]); err == nil {
		return n
	}
	return def
}

// Validate checks required fields and applies defaults, returning a copy.
func Validate(fields []Field, c Config) (Config, error) {
	out := Config{}
	for k, v := range c {
		out[k] = v
	}
	for _, f := range fields {
		if out[f.Key] == "" && f.Default != "" {
			out[f.Key] = f.Default
		}
		if f.Required && out[f.Key] == "" {
			return nil, fmt.Errorf("%s is required", f.Label)
		}
	}
	return out, nil
}
