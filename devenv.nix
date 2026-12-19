# Development environment.
#
#   direnv allow        # or: devenv shell
#   devenv up           # PostgreSQL, Mailpit and whm itself
#   devenv test         # what CI runs: git hooks, vet, lint, race tests
#
# PostgreSQL listens on a unix socket under $DEVENV_RUNTIME only, so it never
# collides with a database already running on the machine.
{ pkgs, lib, config, ... }:

let
  go = config.languages.go.package;
  pgHost = config.env.PGHOST;
  dsn = db: "postgres://whm:whm@/${db}?host=${pgHost}&sslmode=disable";

  # A per-checkout secret key, created on first use. Development only:
  # production keys come from `whm keygen` and live outside the tree.
  secretKey = ''
    key="$DEVENV_STATE/whm/secret-key"
    if [ ! -s "$key" ]; then
      mkdir -p "$(dirname "$key")"
      (umask 077 && head -c 32 /dev/urandom | base64 > "$key")
    fi
    export WHM_SECRET_KEY="$(cat "$key")"
  '';

  waitForDB = ''
    for _ in $(seq 60); do
      psql "$WHM_TEST_DATABASE_URL" -qAtc 'select 1' >/dev/null 2>&1 && break
      sleep 1
    done
    psql "$WHM_TEST_DATABASE_URL" -qAtc 'select 1' >/dev/null
  '';

  http = toString config.processes.whm.ports.http.value;
  smtp = toString config.processes.mailpit.ports.smtp.value;
in
{
  languages.go = {
    enable = true;
    package = pkgs.go_1_27; # go.mod sets the floor; tools come prebuilt from cache.nixos.org
    delve.enable = false;
  };

  packages = [
    pkgs.golangci-lint
    pkgs.govulncheck
    pkgs.git
  ];

  env = {
    # Security floor for what we build and ship, ahead of nixpkgs when a Go
    # point release fixes vulnerabilities. The go command fetches it once and
    # verifies it against the checksum database; govulncheck in CI keeps this
    # honest. Drop it when pkgs.go_1_27 catches up.
    GOTOOLCHAIN = lib.mkForce "go1.27.5";

    WHM_DATABASE_URL = dsn "whm";
    WHM_TEST_DATABASE_URL = dsn "whm_test";
    WHM_DATA_DIR = "${config.env.DEVENV_STATE}/whm/data";
  };

  enterShell = secretKey;

  services.postgres = {
    enable = true;
    package = pkgs.postgresql_17;
    initialDatabases = [
      { name = "whm"; user = "whm"; pass = "whm"; }
      { name = "whm_test"; user = "whm"; pass = "whm"; }
    ];
  };

  # Catches every message the application sends; web UI on its own port.
  services.mailpit.enable = !config.devenv.isTesting;

  processes = lib.optionalAttrs (!config.devenv.isTesting) {
    whm = {
      ports.http.allocate = 8080;
      after = [ "devenv:processes:postgres" ];
      env = {
        WHM_LISTEN = "127.0.0.1:${http}";
        WHM_BASE_URL = "http://localhost:${http}";
        WHM_SMTP_URL = "smtp+insecure://127.0.0.1:${smtp}";
        WHM_MAIL_FROM = "whm@localhost";
      };
      exec = ''
        set -e
        ${secretKey}
        go build -o "$DEVENV_STATE/bin/whm" ./cmd/whm
        "$DEVENV_STATE/bin/whm" migrate
        exec "$DEVENV_STATE/bin/whm" serve
      '';
    };
  };

  # prek (the default) registers config-based hooks with git >= 2.54, which
  # devenv's installer does not recognise yet; pre-commit writes hook files.
  git-hooks.package = pkgs.pre-commit;
  git-hooks.hooks = {
    gofmt = {
      enable = true;
      package = go;
    };
    golangci-lint.enable = true;
  };

  scripts = {
    lint = {
      description = "go vet, golangci-lint and govulncheck";
      exec = ''
        set -e
        go vet ./...
        golangci-lint run ./...
        govulncheck ./...
      '';
    };

    dist = {
      description = "Build reproducible static release archives into ./dist";
      exec = ''
        set -euo pipefail
        version="''${1:-$(git describe --tags --always --dirty)}"
        stamp="$(git log -1 --format=%cI)"
        rm -rf dist && mkdir dist
        for target in linux/amd64 linux/arm64 freebsd/amd64 darwin/arm64; do
          os="''${target%/*}" arch="''${target#*/}"
          name="whm_''${version#v}_''${os}_''${arch}"
          mkdir "dist/$name"
          CGO_ENABLED=0 GOOS="$os" GOARCH="$arch" \
            go build -trimpath -ldflags='-s -w' -o "dist/$name/whm" ./cmd/whm
          cp LICENSE README.md "dist/$name/"
          tar -C dist --sort=name --mtime="$stamp" --owner=0 --group=0 --numeric-owner \
            -cf - "$name" | gzip -n > "dist/$name.tar.gz"
          rm -r "dist/$name"
        done
        (cd dist && sha256sum -- *.tar.gz > SHA256SUMS)
      '';
    };
  };

  enterTest = ''
    set -e
    ${waitForDB}
    go vet ./...
    golangci-lint run ./...
    go test -race -count=1 ./...
  '';
}
