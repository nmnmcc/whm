{
  pkgs,
  config,
  ...
}:

let
  playwrightBrowsers = pkgs.playwright-driver.selectBrowsers {
    withChromium = true;
    withChromiumHeadlessShell = true;
    withFirefox = false;
    withWebkit = false;
    withFfmpeg = false;
  };
  fonts = pkgs.symlinkJoin {
    name = "wsctl-fonts";
    paths = [
      pkgs.noto-fonts
      # The variable fonts of the other package cannot be cut down to the characters of a document.
      pkgs.noto-fonts-cjk-sans-static
    ];
  };
  http = config.processes.wsctl.ports.http.value;
  vite = config.processes.vite.ports.http.value;
  smtp = config.processes.mailpit.ports.smtp.value;
in
{
  languages.javascript = {
    enable = true;
    package = pkgs.nodejs_26;
    pnpm = {
      enable = true;
      install.enable = true;
    };
  };

  packages = [
    pkgs.git
    pkgs.nixfmt
    # hb-subset cuts the fonts for the demo, which everyone has to load who prints in it.
    pkgs.harfbuzz.dev
    # The tests check electronic invoices against the published schemas and rules, and their PDF against PDF/A.
    pkgs.libxml2.bin
    pkgs.saxon-he
    pkgs.verapdf
  ];

  services.postgres = {
    enable = true;
    package = pkgs.postgresql_18;
    initialDatabases = [
      { name = "wsctl"; }
      { name = "wsctl_test"; }
    ];
  };

  services.mailpit.enable = true;

  env = {
    FONTCONFIG_FILE = pkgs.makeFontsConf { fontDirectories = [ fonts ]; };
    PLAYWRIGHT_BROWSERS_PATH = "${playwrightBrowsers}";
    # The version of playwright-core that these browsers belong to.
    PLAYWRIGHT_VERSION = pkgs.playwright-driver.version;
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
    PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";

    WSCTL_DATABASE_URL = "postgres:///wsctl?host=${config.env.PGHOST}";
    WSCTL_TEST_DATABASE_URL = "postgres:///wsctl_test?host=${config.env.PGHOST}";
    WSCTL_SECRET_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
    WSCTL_FONTS = "${fonts}/share/fonts";
    WSCTL_DATA_DIR = "${config.env.DEVENV_STATE}/wsctl";
    WSCTL_URL = "http://localhost:${toString http}";
    WSCTL_SMTP_HOST = "127.0.0.1";
    WSCTL_SMTP_PORT = toString smtp;
    WSCTL_SMTP_TLS = "none";
    WSCTL_MAIL_FROM = "wsctl@example.com";
  };

  processes.vite = {
    exec = "exec pnpm vite --port ${toString vite} --strictPort";
    ports.http.allocate = 5173;
  };

  processes.wsctl = {
    exec = ''
      pnpm wsctl migrate
      WSCTL_PORT=${toString http} WSCTL_VITE_URL=http://localhost:${toString vite} exec pnpm dev
    '';
    after = [ "devenv:processes:postgres" ];
    ports.http.allocate = 8080;
    ready = {
      http.get = {
        port = http;
        path = "/healthz";
      };
      timeout = 60;
    };
  };

  git-hooks.hooks.check = {
    enable = true;
    entry = "pnpm check";
    pass_filenames = false;
  };

  enterTest = "pnpm test";
}
