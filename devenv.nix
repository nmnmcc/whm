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
  http = config.processes.whm.ports.http.value;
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
  ];

  services.postgres = {
    enable = true;
    package = pkgs.postgresql_18;
    initialDatabases = [
      { name = "whm"; }
      { name = "whm_test"; }
    ];
  };

  services.mailpit.enable = true;

  env = {
    FONTCONFIG_FILE = pkgs.makeFontsConf {
      fontDirectories = [
        pkgs.noto-fonts
        pkgs.noto-fonts-cjk-sans
      ];
    };
    PLAYWRIGHT_BROWSERS_PATH = "${playwrightBrowsers}";
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
    PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";

    WHM_DATABASE_URL = "postgres:///whm?host=${config.env.PGHOST}";
    WHM_TEST_DATABASE_URL = "postgres:///whm_test?host=${config.env.PGHOST}";
    WHM_SECRET_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
    WHM_DATA_DIR = "${config.env.DEVENV_STATE}/whm";
    WHM_BASE_URL = "http://localhost:${toString http}";
    WHM_SMTP_URL = "smtp://127.0.0.1:${toString smtp}";
    WHM_MAIL_FROM = "whm@localhost";
  };

  processes.whm = {
    exec = "exec pnpm dev --port ${toString http} --strictPort";
    after = [ "devenv:processes:postgres" ];
    ports.http.allocate = 8080;
    ready.http.get = {
      port = http;
      path = "/healthz";
    };
  };

  git-hooks.hooks.check = {
    enable = true;
    entry = "pnpm check";
    pass_filenames = false;
  };

  enterTest = "pnpm test";
}
