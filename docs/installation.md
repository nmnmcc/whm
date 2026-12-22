---
title: Installation
description: How to install wsctl from its source, put nginx or Caddy in front of it, and run it as a service.
order: 2
---

wsctl is installed from its source. There is no release, no package and no container image so far.

## What you need

| What                                                    | Why                                                                                                                                        |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Node.js 26 or later                                     | wsctl runs on it. The source is TypeScript, which Node.js runs as it is                                                                    |
| PostgreSQL 18 or later                                  | Holds all data and the queue of jobs. Earlier versions lack the IDs that wsctl uses (`uuidv7`)                                             |
| The extensions `btree_gist` and `pg_trgm` of PostgreSQL | Keep an account at a server to one customer, and find parts of words. Some systems have them in a package of its own, `postgresql-contrib` |
| A directory for files                                   | Attachments, downloads and pictures lie there. Only the user that runs wsctl writes into it                                                |
| Noto Sans and Noto Sans CJK                             | The fonts of invoices. On Debian they are `fonts-noto-core` and `fonts-noto-cjk`                                                           |

wsctl does not start without any of these, and [`doctor`](#check-it) says which one is missing. To be of use it needs two
more:

- **a web server with a certificate** in front, as wsctl speaks plain HTTP and refuses a public address without HTTPS,
- **a mail server**, be it yours or that of a provider. Without one, mails only go to the log.

wsctl needs nothing else: no Redis and no cron job. The programs that do the daily work are part of it.

## Install it

Make a user of the system, a directory for the data and a database. PostgreSQL lets a user of the system in over its socket
without a password if its own user has the same name.

```bash
useradd --system --home-dir /var/lib/wsctl --shell /usr/sbin/nologin wsctl
install -d -o wsctl -g wsctl -m 0700 /var/lib/wsctl
sudo -u postgres createuser wsctl
sudo -u postgres createdb --owner=wsctl --encoding=UTF8 --template=template0 wsctl
```

Fetch the source, and have [pnpm](https://pnpm.io) get the libraries and build the part that runs in browsers:

```bash
git clone https://github.com/nmnmcc/wsctl /opt/wsctl
cd /opt/wsctl
pnpm install --frozen-lockfile
pnpm build
```

The build needs the packages for development too, so do not leave them out with `--prod`.

## Configure it

wsctl is configured with environment variables. Put them in a file that only root and wsctl can read, such as
`/etc/wsctl/wsctl.env`:

```ini
WSCTL_DATABASE_URL="postgres:///wsctl?host=/var/run/postgresql&user=wsctl"
WSCTL_SECRET_KEY="…"
WSCTL_URL="https://my.example.com"
WSCTL_DATA_DIR="/var/lib/wsctl"
WSCTL_TRUSTED_PROXIES="127.0.0.1/32"
WSCTL_SMTP_HOST="mail.example.com"
WSCTL_SMTP_USER="wsctl"
WSCTL_SMTP_PASSWORD="…"
WSCTL_MAIL_FROM="billing@example.com"
```

```bash
chown root:wsctl /etc/wsctl/wsctl.env
chmod 0640 /etc/wsctl/wsctl.env
```

`WSCTL_SECRET_KEY` seals the credentials that wsctl stores. Make one, once:

```bash
node src/main.ts keygen
```

Keep a copy of it apart from your backups. Without the key, the stored passwords and API keys are lost.
[Configuration](configuration.md) has all variables.

## Check it

`doctor` looks at everything that wsctl needs, says what is missing and what to do about it, and changes nothing. Run it as the
user `wsctl` with the variables of the file, since another user may write where that one cannot:

```bash
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl; exec node src/main.ts doctor'
```

```text
✓ Node.js 26 or later (26.14.0)
✓ The variables of the environment
✓ The database answers at /run/postgresql/.s.PGSQL.5432
✓ PostgreSQL 18 or later (18.7)
✓ The extensions btree_gist and pg_trgm of PostgreSQL
✗ The database has no tables yet. Run `wsctl install`.
✓ A directory for files (/var/lib/wsctl)
✓ The plugins
✓ Noto Sans and Noto Sans CJK
✓ The pages are built

wsctl does not run like this. Once it is right, run this again: there is more to look at then.
```

That there are no tables is right at this point: the next step makes them. Run `doctor` once more after that. Then it also
looks at what wsctl can do without but you should not: whether the mail server lets wsctl in, whether the domain of your
mails has records for SPF and DMARC, whether `WSCTL_TRUSTED_PROXIES` fits, and whatever else **Reports → Health** shows.

`install`, `migrate` and `serve` look at the same things before they begin, and stop with the same lines. With `--json`,
`doctor` answers in [JSON](operating.md#on-the-command-line).

## Make the first administrator

`install` creates the tables, the settings and the first administrator. It asks for what it is not told: the company,
its language and time zone, the currency, and your name, address and password. Run it as the user `wsctl` with the
variables of the file:

```bash
sudo -u wsctl bash -c 'set -a; . /etc/wsctl/wsctl.env; cd /opt/wsctl; exec node src/main.ts install'
```

Every answer can be given on the command line as well. Then nothing is asked:

```bash
export WSCTL_ADMIN_PASSWORD='at least twelve characters'
node src/main.ts install \
  --company 'Example Hosting' --language en --time-zone Europe/Berlin --currency EUR \
  --name 'Ada Example' --email ada@example.com
```

| Option        | Meaning                                                                       |
| ------------- | ----------------------------------------------------------------------------- |
| `--company`   | The name of the company                                                       |
| `--language`  | The default language: `en`, `de`, `fr`, `ja`, `pt-BR`, `zh-Hans` or `zh-Hant` |
| `--time-zone` | Decides when a day begins, such as `Europe/Berlin`                            |
| `--currency`  | The default currency, as three letters of ISO 4217                            |
| `--name`      | Your name. Customers see it beside your answers to their tickets              |
| `--email`     | The address that you sign in with                                             |

The command ends with the address to sign in at. Run a second time, it changes nothing and says that there is an
administrator.

## Run it as a service

A unit for systemd, `/etc/systemd/system/wsctl.service`:

```ini
[Unit]
Description=wsctl
Wants=network-online.target
After=network-online.target postgresql.service

[Service]
User=wsctl
Group=wsctl
WorkingDirectory=/opt/wsctl
EnvironmentFile=/etc/wsctl/wsctl.env
ExecStart=/usr/bin/node src/main.ts serve
Restart=on-failure
RestartSec=5
# Something is missing or set up wrong. It stays so until somebody changes it.
RestartPreventExitStatus=78
# How Node.js ends when it is asked to stop.
SuccessExitStatus=130
StateDirectory=wsctl
StateDirectoryMode=0700
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
```

```bash
systemctl enable --now wsctl
curl http://127.0.0.1:8080/healthz
```

`/healthz` answers `ok` when wsctl reaches its database and the tables are there, and 503 otherwise. Make sure that
`/usr/bin/node` is the Node.js that you installed.

When it is told to stop, wsctl takes no new requests and gives those that are open ten seconds to end. Jobs that were
not done stay in the database and are done after the next start.

## Put a web server in front

wsctl listens on `127.0.0.1:8080`. The web server in front of it has three duties: the certificate, to pass on the
address of the visitor in `X-Forwarded-For`, and to let uploads through. Attachments of tickets can have up to ten files
of 8 MB, and files for customers to download up to 100 MB, unless you change that in the settings.

`WSCTL_TRUSTED_PROXIES` has to name the web server, as a network such as `127.0.0.1/32`. Otherwise wsctl ignores the
header, every visitor seems to come from the same address, and the [limits on sign-in](security.md#limits) count them
all as one.

### nginx

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name my.example.com;

    ssl_certificate     /etc/letsencrypt/live/my.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/my.example.com/privkey.pem;

    # Ten files of 8 MB each with a message, or one of 100 MB to download.
    client_max_body_size 110m;

    # Links in mails let people in, and the log of nginx would have them.
    access_log off;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        # Some panels take minutes to set something up.
        proxy_read_timeout 15m;
    }
}
```

### Caddy

Caddy gets the certificate by itself and passes on the address of the visitor without being told.

```caddy
my.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

### Below a path

wsctl can live below a path, beside a website that is there already. Give `WSCTL_URL` the path, such as
`https://example.com/billing`, and pass the requests on **with** the path. wsctl expects it, also in `/billing/healthz`.

```nginx
location /billing {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 15m;
    client_max_body_size 90m;
    access_log off;
}
```

There is no slash after the port in `proxy_pass`: with one, nginx would cut off the path.

```caddy
example.com {
	reverse_proxy /billing* 127.0.0.1:8080
	root * /var/www/example.com
	file_server
}
```

The path can have letters, digits and the signs `.`, `_`, `~` and `-`. The cookies of wsctl are valid for the whole host
all the same. So do not put two installations below two paths of one host, as signing in to one would sign you out of
the other.

### Several processes

A process of wsctl uses one core. If that is not enough, start more of them with the same variables, each with a
`WSCTL_PORT` of its own. The web server has to send the same visitor to the same process, as each process counts failed
sign-ins for itself.

```nginx
upstream wsctl {
    ip_hash;
    server 127.0.0.1:8081;
    server 127.0.0.1:8082;
    keepalive 16;
}
```

Then `proxy_pass http://wsctl;` takes the place of the address. In Caddy:

```caddy
my.example.com {
	reverse_proxy 127.0.0.1:8081 127.0.0.1:8082 {
		lb_policy client_ip_hash
		health_uri /healthz
	}
}
```

With systemd, name the unit `wsctl@.service`, add the line `Environment=WSCTL_PORT=%i`, leave `WSCTL_PORT` out of the
file, and start `wsctl@8081` and `wsctl@8082`. [Operating wsctl](operating.md#several-processes) says what else to think
of.

## After that

Sign in at `/admin`, below the address in `WSCTL_URL`, and go on with the [first steps](first-steps.md).

The payment providers and tax authorities that come with wsctl are there already. Others come as
[plugins](plugins.md#installing-one): name them in `WSCTL_PLUGINS`, run `wsctl plugins install` and `wsctl migrate` as the
user of wsctl, and restart it.
