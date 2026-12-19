{ pkgs, config, ... }:

let
  http = config.processes.whm.ports.http.value;
  smtp = config.processes.mailpit.ports.smtp.value;
in
{
  languages.go = {
    enable = true;
    version = "1.27.5";
  };

  packages = with pkgs; [
    golangci-lint
    goreleaser
    govulncheck
    playwright-test
  ];

  services.postgres = {
    enable = true;
    package = pkgs.postgresql_17;
    initialDatabases = [
      { name = "whm"; }
      { name = "whm_test"; }
    ];
  };

  services.mailpit.enable = true;

  env = {
    FONTCONFIG_FILE = pkgs.makeFontsConf {
      fontDirectories = with pkgs; [
        noto-fonts
        noto-fonts-cjk-sans
      ];
    };
    PLAYWRIGHT_BROWSERS_PATH = pkgs.playwright-driver.browsers;
    WHM_DATABASE_URL = "postgres:///whm";
    WHM_TEST_DATABASE_URL = "postgres:///whm_test";
    WHM_SECRET_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
    WHM_DATA_DIR = "${config.env.DEVENV_STATE}/whm";
    WHM_LISTEN = "127.0.0.1:${toString http}";
    WHM_BASE_URL = "http://localhost:${toString http}";
    WHM_SMTP_URL = "smtp+insecure://127.0.0.1:${toString smtp}";
    WHM_MAIL_FROM = "whm@localhost";
  };

  processes.whm = {
    exec = "go run ./cmd/whm migrate && exec go run ./cmd/whm serve";
    after = [ "devenv:processes:postgres" ];
    ports.http.allocate = 8080;
    ready.http.get = {
      port = http;
      path = "/healthz";
    };
  };

  git-hooks.hooks = {
    gofmt.enable = true;
    golangci-lint.enable = true;
    templ = {
      enable = true;
      entry = "go tool templ generate -check -path internal/web";
      files = "\\.templ$|_templ\\.go$";
      pass_filenames = false;
    };
  };

  enterTest = "go test -race ./...";
}
