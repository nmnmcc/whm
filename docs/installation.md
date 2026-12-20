---
title: Installation
description: How to install whm from its source, put nginx or Caddy in front of it, and run it as a service.
order: 2
---

whm is installed from its source. There is no release, no package and no container image so far.

## What you need

| What                            | Why                                                                                                                                                                                                            |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node.js 26 or later             | whm runs on it. The source is TypeScript, which Node.js runs as it is                                                                                                                                          |
| pnpm                            | Installs the libraries                                                                                                                                                                                         |
| PostgreSQL 18 or later          | Holds all data and the queue of jobs. Earlier versions lack the IDs that whm uses (`uuidv7`). Its extension `pg_trgm` finds parts of words; some systems have it in a package of its own, `postgresql-contrib` |
| Noto Sans and Noto Sans CJK     | The fonts of invoices. On Debian they are `fonts-noto-core` and `fonts-noto-cjk`. whm does not start without                                                                                                   |
| A web server with a certificate | whm speaks plain HTTP and refuses a public address without HTTPS                                                                                                                                               |
| A mail server                   | Takes the mails that whm sends. Without one they only go to the log                                                                                                                                            |

whm needs nothing else: no Redis and no cron job. The programs that do the daily work are part of it.

## Install it

Make a user of the system, a directory for the data and a database. PostgreSQL lets a user of the system in over its socket
without a password if its own user has the same name.

```bash
useradd --system --home-dir /var/lib/whm --shell /usr/sbin/nologin whm
install -d -o whm -g whm -m 0700 /var/lib/whm
sudo -u postgres createuser whm
sudo -u postgres createdb --owner=whm --encoding=UTF8 --template=template0 whm
```

Fetch the source and build the part that runs in browsers:

```bash
git clone https://github.com/nmnmcc/whm /opt/whm
cd /opt/whm
pnpm install --frozen-lockfile
pnpm build
```

The build needs the packages for development too, so do not leave them out with `--prod`.

## Configure it

whm is configured with environment variables. Put them in a file that only root and whm can read, such as `/etc/whm/whm.env`:

```ini
WHM_DATABASE_URL="postgres:///whm?host=/var/run/postgresql&user=whm"
WHM_SECRET_KEY="…"
WHM_URL="https://my.example.com"
WHM_DATA_DIR="/var/lib/whm"
WHM_TRUSTED_PROXIES="127.0.0.1/32"
WHM_SMTP_HOST="mail.example.com"
WHM_SMTP_USER="whm"
WHM_SMTP_PASSWORD="…"
WHM_MAIL_FROM="billing@example.com"
```

```bash
chown root:whm /etc/whm/whm.env
chmod 0640 /etc/whm/whm.env
```

`WHM_SECRET_KEY` seals the credentials that whm stores. Make one, once:

```bash
node src/main.ts keygen
```

Keep a copy of it apart from your backups. Without the key, the stored passwords and API keys are lost.
[Configuration](configuration.md) has all variables.

## Make the first administrator

`install` creates the tables, the settings and the first administrator. It asks for what it is not told: the company, its
language and time zone, the currency, and your name, address and password. Run it as the user `whm` with the variables of the
file:

```bash
sudo -u whm bash -c 'set -a; . /etc/whm/whm.env; cd /opt/whm; exec node src/main.ts install'
```

Every answer can be given on the command line as well. Then nothing is asked:

```bash
export WHM_ADMIN_PASSWORD='at least ten characters'
node src/main.ts install \
  --company 'Example Hosting' --country DE --language en --time-zone Europe/Berlin --currency EUR \
  --name 'Ada Example' --email ada@example.com
```

| Option        | Meaning                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------- |
| `--company`   | The name of the company                                                                             |
| `--country`   | Its country, as two letters of ISO 3166. It is never asked for, as it can be set on the pages later |
| `--language`  | The default language: `en`, `de`, `fr`, `ja`, `pt-BR`, `zh-Hans` or `zh-Hant`                       |
| `--time-zone` | Decides when a day begins, such as `Europe/Berlin`                                                  |
| `--currency`  | The default currency, as three letters of ISO 4217                                                  |
| `--name`      | Your name. Customers see it beside your answers to their tickets                                    |
| `--email`     | The address that you sign in with                                                                   |

The command ends with the address to sign in at. Run a second time, it changes nothing and says that there is an
administrator.

## Run it as a service

A unit for systemd, `/etc/systemd/system/whm.service`:

```ini
[Unit]
Description=whm
Wants=network-online.target
After=network-online.target postgresql.service

[Service]
User=whm
Group=whm
WorkingDirectory=/opt/whm
EnvironmentFile=/etc/whm/whm.env
ExecStart=/usr/bin/node src/main.ts serve
Restart=on-failure
RestartSec=5
# How Node.js ends when it is asked to stop.
SuccessExitStatus=130
StateDirectory=whm
StateDirectoryMode=0700
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict

[Install]
WantedBy=multi-user.target
```

```bash
systemctl enable --now whm
curl http://127.0.0.1:8080/healthz
```

`/healthz` answers `ok` when whm reaches its database and the tables are there, and 503 otherwise. Make sure that
`/usr/bin/node` is the Node.js that you installed.

When it is told to stop, whm takes no new requests and gives those that are open ten seconds to end. Jobs that were not done
stay in the database and are done after the next start.

## Put a web server in front

whm listens on `127.0.0.1:8080`. The web server in front of it has three duties: the certificate, to pass on the address of
the visitor in `X-Forwarded-For`, and to let uploads through. Attachments of tickets can have up to ten files of 8 MB, unless
you change that in the settings.

`WHM_TRUSTED_PROXIES` has to name the web server, as a network such as `127.0.0.1/32`. Otherwise whm ignores the header,
every visitor seems to come from the same address, and the [limits on sign-in](security.md#limits) count them all as one.

### nginx

```nginx
server {
    listen 443 ssl;
    http2 on;
    server_name my.example.com;

    ssl_certificate     /etc/letsencrypt/live/my.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/my.example.com/privkey.pem;

    # Ten files of 8 MB each, and the message.
    client_max_body_size 90m;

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

whm can live below a path, beside a website that is there already. Give `WHM_URL` the path, such as
`https://example.com/billing`, and pass the requests on **with** the path. whm expects it, also in `/billing/healthz`.

```nginx
location /billing {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 15m;
    client_max_body_size 90m;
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

The path can have letters, digits and the signs `.`, `_`, `~` and `-`. The cookies of whm are valid for the whole host all
the same. So do not put two installations below two paths of one host, as signing in to one would sign you out of the other.

### Several processes

A process of whm uses one core. If that is not enough, start more of them with the same variables, each with a `WHM_PORT` of
its own. The web server has to send the same visitor to the same process, as each process counts failed sign-ins for itself.

```nginx
upstream whm {
    ip_hash;
    server 127.0.0.1:8081;
    server 127.0.0.1:8082;
    keepalive 16;
}
```

Then `proxy_pass http://whm;` takes the place of the address. In Caddy:

```caddy
my.example.com {
	reverse_proxy 127.0.0.1:8081 127.0.0.1:8082 {
		lb_policy client_ip_hash
		health_uri /healthz
	}
}
```

With systemd, name the unit `whm@.service`, add the line `Environment=WHM_PORT=%i`, leave `WHM_PORT` out of the file, and
start `whm@8081` and `whm@8082`. [Operating whm](operating.md#several-processes) says what else to think of.

## After that

Sign in at `/admin`, below the address in `WHM_URL`, and go on with the [first steps](first-steps.md).
