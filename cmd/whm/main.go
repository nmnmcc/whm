// Command whm is a web hosting billing and automation system.
//
// Configuration comes from WHM_* environment variables (see internal/config);
// everything else lives in the database and is edited in the admin area.
package main

import (
	"bufio"
	"context"
	"errors"
	"flag"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"runtime/debug"
	"strings"
	"syscall"
	"time"

	"golang.org/x/term"

	"github.com/nmnmcc/whm/internal/config"
	"github.com/nmnmcc/whm/internal/core"
	"github.com/nmnmcc/whm/internal/db"
	"github.com/nmnmcc/whm/internal/gateway"
	"github.com/nmnmcc/whm/internal/gateway/banktransfer"
	"github.com/nmnmcc/whm/internal/gateway/paypal"
	"github.com/nmnmcc/whm/internal/gateway/stripe"
	"github.com/nmnmcc/whm/internal/mail"
	"github.com/nmnmcc/whm/internal/provision"
	"github.com/nmnmcc/whm/internal/provision/cpanel"
	"github.com/nmnmcc/whm/internal/provision/directadmin"
	"github.com/nmnmcc/whm/internal/provision/manual"
	"github.com/nmnmcc/whm/internal/provision/plesk"
	"github.com/nmnmcc/whm/internal/provision/proxmox"
	"github.com/nmnmcc/whm/internal/registrar"
	regmanual "github.com/nmnmcc/whm/internal/registrar/manual"
	"github.com/nmnmcc/whm/internal/registrar/namecheap"
	"github.com/nmnmcc/whm/internal/registrar/namesilo"
	"github.com/nmnmcc/whm/internal/registrar/resellerclub"
	"github.com/nmnmcc/whm/internal/secret"
	"github.com/nmnmcc/whm/internal/web"
)

const usage = `usage: whm <command> [flags]

commands:
  serve       run the web server and background jobs
  migrate     apply database migrations
  bootstrap   create the first administrator and default data
  daily       run the daily billing pass now (normally scheduled)
  receive     turn an e-mail on standard input into a ticket or reply
  keygen      print a new WHM_SECRET_KEY
  version     print version information
`

func main() {
	log := slog.New(slog.NewTextHandler(os.Stderr, nil))
	if len(os.Args) < 2 {
		fmt.Fprint(os.Stderr, usage)
		os.Exit(2)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	cmd, args := os.Args[1], os.Args[2:]
	var err error
	switch cmd {
	case "serve":
		err = serve(ctx, log, args)
	case "migrate":
		err = migrate(ctx, log, args)
	case "bootstrap":
		err = bootstrap(ctx, log, args)
	case "daily":
		err = daily(ctx, log, args)
	case "receive":
		err = receive(ctx, log, args)
	case "keygen":
		fmt.Println(secret.GenerateKey())
	case "version":
		fmt.Println(version())
	case "help", "-h", "-help", "--help":
		fmt.Print(usage)
	default:
		fmt.Fprintf(os.Stderr, "whm: unknown command %q\n\n%s", cmd, usage)
		os.Exit(2)
	}
	if err != nil {
		code := 1
		var ue *core.UserError
		if errors.As(err, &ue) {
			fmt.Fprintln(os.Stderr, "whm:", ue.Msg)
		} else {
			log.Error(cmd+" failed", "err", err)
		}
		if cmd == "receive" {
			code = exTempFail
			if ue != nil {
				code = exDataErr
			}
		}
		stop()
		os.Exit(code)
	}
}

// Exit codes of sysexits.h, which tell a mail server to return a message to
// its sender, or to keep it and deliver it again later.
const (
	exDataErr  = 65
	exTempFail = 75
)

func version() string {
	bi, ok := debug.ReadBuildInfo()
	if !ok {
		return "whm (unknown version)"
	}
	v := "whm " + bi.Main.Version
	for _, s := range bi.Settings {
		switch s.Key {
		case "vcs.revision":
			v += " " + s.Value
		case "vcs.modified":
			if s.Value == "true" {
				v += "+dirty"
			}
		}
	}
	return v + " " + bi.GoVersion
}

// open connects to the database and assembles the core. workers is the
// number of job workers this process runs; 0 makes it enqueue-only.
func open(ctx context.Context, log *slog.Logger, workers int) (*core.Core, config.Config, error) {
	cfg, err := config.FromEnv()
	if err != nil {
		return nil, cfg, err
	}
	box, err := secret.FromBase64(cfg.SecretKey)
	if err != nil {
		return nil, cfg, fmt.Errorf("WHM_SECRET_KEY: %w", err)
	}
	var mailer mail.Mailer = mail.Log{L: log}
	if cfg.SMTPURL != "" {
		if mailer, err = mail.NewSMTP(cfg.SMTPURL, cfg.MailFrom); err != nil {
			return nil, cfg, err
		}
	}
	pool, err := db.Open(ctx, cfg.DatabaseURL)
	if err != nil {
		return nil, cfg, err
	}
	if workers < 0 {
		workers = cfg.Workers
	}
	c, err := core.New(ctx, core.Options{
		DB:     pool,
		Box:    box,
		Mailer: mailer,
		Modules: provision.NewRegistry(
			manual.New(), cpanel.New(), directadmin.New(), plesk.New(), proxmox.New()),
		Registrars: registrar.NewRegistry(
			regmanual.Registrar{}, namecheap.New(), namesilo.New(), resellerclub.New()),
		Gateways: gateway.NewRegistry(
			banktransfer.New(), stripe.New(), paypal.New()),
		Log:     log,
		BaseURL: cfg.BaseURL,
		DataDir: cfg.DataDir,
		Workers: workers,
	})
	if err != nil {
		pool.Close()
		return nil, cfg, err
	}
	return c, cfg, nil
}

func parse(fs *flag.FlagSet, args []string) error {
	fs.SetOutput(os.Stderr)
	if err := fs.Parse(args); err != nil {
		return err
	}
	if fs.NArg() > 0 {
		return fmt.Errorf("%s: unexpected argument %q", fs.Name(), fs.Arg(0))
	}
	return nil
}

func migrate(ctx context.Context, log *slog.Logger, args []string) error {
	if err := parse(flag.NewFlagSet("migrate", flag.ExitOnError), args); err != nil {
		return err
	}
	url := os.Getenv("WHM_DATABASE_URL")
	if url == "" {
		return errors.New("WHM_DATABASE_URL is required")
	}
	pool, err := db.Open(ctx, url)
	if err != nil {
		return err
	}
	defer pool.Close()
	return db.Migrate(ctx, pool, log)
}

func bootstrap(ctx context.Context, log *slog.Logger, args []string) error {
	fs := flag.NewFlagSet("bootstrap", flag.ExitOnError)
	email := fs.String("email", "", "administrator e-mail address (required)")
	name := fs.String("name", "Administrator", "administrator name")
	currency := fs.String("currency", "USD", "default currency (ISO 4217)")
	if err := parse(fs, args); err != nil {
		return err
	}
	if *email == "" {
		return errors.New("bootstrap: -email is required")
	}
	password, err := readPassword(os.Stdin, os.Stderr)
	if err != nil {
		return err
	}
	c, _, err := open(ctx, log, 0)
	if err != nil {
		return err
	}
	defer c.DB.Close()
	return c.Bootstrap(ctx, *email, *name, password, strings.ToUpper(*currency))
}

// readPassword prompts on a terminal, or reads one line from a pipe so that
// provisioning scripts never put the password on a command line.
func readPassword(in *os.File, out io.Writer) (string, error) {
	if term.IsTerminal(int(in.Fd())) {
		fmt.Fprint(out, "Password: ")
		p, err := term.ReadPassword(int(in.Fd()))
		fmt.Fprintln(out)
		if err != nil {
			return "", err
		}
		fmt.Fprint(out, "Repeat:   ")
		q, err := term.ReadPassword(int(in.Fd()))
		fmt.Fprintln(out)
		if err != nil {
			return "", err
		}
		if string(p) != string(q) {
			return "", errors.New("passwords do not match")
		}
		return string(p), nil
	}
	line, err := bufio.NewReader(in).ReadString('\n')
	if err != nil && !errors.Is(err, io.EOF) {
		return "", err
	}
	return strings.TrimRight(line, "\r\n"), nil
}

func daily(ctx context.Context, log *slog.Logger, args []string) error {
	if err := parse(flag.NewFlagSet("daily", flag.ExitOnError), args); err != nil {
		return err
	}
	c, _, err := open(ctx, log, 0)
	if err != nil {
		return err
	}
	defer c.DB.Close()
	return c.Daily(ctx)
}

// receive is called by the mail server for every message to a support
// address, for example from an alias: support: "|/usr/bin/whm receive".
func receive(ctx context.Context, log *slog.Logger, args []string) error {
	if err := parse(flag.NewFlagSet("receive", flag.ExitOnError), args); err != nil {
		return err
	}
	c, _, err := open(ctx, log, 0)
	if err != nil {
		return err
	}
	defer c.DB.Close()
	return c.ReceiveMail(ctx, os.Stdin)
}

func serve(ctx context.Context, log *slog.Logger, args []string) error {
	if err := parse(flag.NewFlagSet("serve", flag.ExitOnError), args); err != nil {
		return err
	}
	c, cfg, err := open(ctx, log, -1)
	if err != nil {
		return err
	}
	defer c.DB.Close()
	if err := c.Start(ctx); err != nil {
		return err
	}

	site, err := web.New(web.Options{Core: c, Log: log, Secure: cfg.Secure(), TrustProxy: cfg.TrustProxy, SourceURL: cfg.SourceURL})
	if err != nil {
		return err
	}
	defer site.Close()
	srv := &http.Server{
		Addr:              cfg.Listen,
		Handler:           site,
		ReadHeaderTimeout: 10 * time.Second,
		// Long enough for attachments over a slow line and for control
		// panels that take their time to create an account.
		ReadTimeout:    5 * time.Minute,
		WriteTimeout:   5 * time.Minute,
		IdleTimeout:    120 * time.Second,
		MaxHeaderBytes: 64 << 10,
		ErrorLog:       slog.NewLogLogger(log.Handler(), slog.LevelWarn),
	}
	errc := make(chan error, 1)
	go func() { errc <- srv.ListenAndServe() }()
	log.Info("listening", "addr", cfg.Listen, "url", cfg.BaseURL, "version", version())

	select {
	case err = <-errc:
	case <-ctx.Done():
		log.Info("shutting down")
	}
	shutdown, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()
	err = errors.Join(ignoreClosed(err), srv.Shutdown(shutdown), c.Stop(shutdown))
	return err
}

func ignoreClosed(err error) error {
	if errors.Is(err, http.ErrServerClosed) {
		return nil
	}
	return err
}
