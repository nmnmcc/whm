// Package config reads process configuration from the environment.
//
// Only what is needed before the database is reachable lives here; every
// business setting is stored in the database and edited in the admin area.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
)

// Config is the process configuration.
type Config struct {
	DatabaseURL string // WHM_DATABASE_URL
	Listen      string // WHM_LISTEN, default ":8080"
	BaseURL     string // WHM_BASE_URL, public URL, e.g. https://billing.example.com
	SecretKey   string // WHM_SECRET_KEY, base64 32 bytes; seals stored credentials
	DataDir     string // WHM_DATA_DIR, attachments; default ./data
	SMTPURL     string // WHM_SMTP_URL, smtp://user:pass@host:587 or smtps://...; empty logs mail
	MailFrom    string // WHM_MAIL_FROM
	TrustProxy  bool   // WHM_TRUST_PROXY: honour X-Forwarded-For from a reverse proxy
	SourceURL   string // WHM_SOURCE_URL: where users get the source of what is running, when it was modified (AGPL section 13)
	Workers     int    // job workers; 0 disables background processing in this process
}

// FromEnv reads and validates the configuration.
func FromEnv() (Config, error) {
	c := Config{
		DatabaseURL: os.Getenv("WHM_DATABASE_URL"),
		Listen:      envOr("WHM_LISTEN", ":8080"),
		BaseURL:     strings.TrimRight(os.Getenv("WHM_BASE_URL"), "/"),
		SecretKey:   os.Getenv("WHM_SECRET_KEY"),
		DataDir:     envOr("WHM_DATA_DIR", "data"),
		SMTPURL:     os.Getenv("WHM_SMTP_URL"),
		MailFrom:    os.Getenv("WHM_MAIL_FROM"),
		TrustProxy:  os.Getenv("WHM_TRUST_PROXY") == "1",
		SourceURL:   envOr("WHM_SOURCE_URL", "https://github.com/nmnmcc/whm"),
		Workers:     10,
	}
	if v := os.Getenv("WHM_WORKERS"); v != "" {
		if _, err := fmt.Sscan(v, &c.Workers); err != nil || c.Workers < 0 {
			return c, errors.New("config: WHM_WORKERS must be a non-negative integer")
		}
	}
	var errs []error
	if c.DatabaseURL == "" {
		errs = append(errs, errors.New("WHM_DATABASE_URL is required"))
	}
	if c.SecretKey == "" {
		errs = append(errs, errors.New("WHM_SECRET_KEY is required (generate one with `whm keygen`)"))
	}
	if c.BaseURL == "" {
		errs = append(errs, errors.New("WHM_BASE_URL is required"))
	} else if u, err := url.Parse(c.BaseURL); err != nil || (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" {
		errs = append(errs, errors.New("WHM_BASE_URL must be an absolute http(s) URL"))
	}
	return c, errors.Join(errs...)
}

// Secure reports whether the public URL is HTTPS (cookies get Secure).
func (c Config) Secure() bool { return strings.HasPrefix(c.BaseURL, "https://") }

func envOr(k, def string) string {
	if v := os.Getenv(k); v != "" {
		return v
	}
	return def
}
