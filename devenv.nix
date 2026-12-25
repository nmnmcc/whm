{
  pkgs,
  config,
  ...
}:

let
  playwrightBrowsers = pkgs.playwright-driver.selectBrowsers {
    withChromium = true;
    withChromiumHeadlessShell = true;
    withFirefox = true;
    withWebkit = true;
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
  # With the Java that veraPDF needs anyway. By itself it brings another one, of 600 MB.
  saxon = pkgs.saxon-he.override { inherit (pkgs) jre; };
  # The rules of Peppol BIS Billing 3.0 as two stylesheets. OpenPEPPOL publishes them without a licence that allows copies,
  # so they are not part of the source. SchXslt, from Maven Central, turns their Schematron into XSLT. Each file is pinned
  # by its hash and fetched once, so that no test depends on whether these sites answer while it runs.
  peppolRules =
    let
      rules =
        syntax: sha256:
        pkgs.fetchurl {
          # GitHub answers 503 at times, so a second place that has the same files is asked then.
          urls = map (at: "${at}/rules/sch/PEPPOL-EN16931-${syntax}.sch") [
            "https://raw.githubusercontent.com/OpenPEPPOL/peppol-bis-invoice-3/3.1.0"
            "https://cdn.jsdelivr.net/gh/OpenPEPPOL/peppol-bis-invoice-3@3.1.0"
          ];
          name = "PEPPOL-EN16931-${syntax}.sch";
          inherit sha256;
        };
      ubl = rules "UBL" "6436303f7a2c1a4bf5eddd5c89fb0c60e2d563cd725f2ab12b2fd5ad98680ad6";
      cii = rules "CII" "c59662cf01b1a770f65506aec04bd05b19e2687d402a2ad430b097ba8712d38e";
      schxslt = pkgs.fetchurl {
        # Maven Central turns away callers that ask often, as the runners of CI do together.
        urls = map (at: "${at}/name/dmaus/schxslt/schxslt/1.10.1/schxslt-1.10.1.jar") [
          "https://repo1.maven.org/maven2"
          "https://maven-central.storage-download.googleapis.com/maven2"
        ];
        sha256 = "4f4f21edab7b37f96ad59ae12a344d3510f1092ac46b6d81a4efa0120b73cb58";
      };
    in
    pkgs.runCommand "peppol-rules-3.1.0" { nativeBuildInputs = [ saxon ]; } ''
      mkdir $out
      compile() {
        saxon-he "-s:$2" "-xsl:jar:file:${schxslt}!/xslt/2.0/pipeline-for-svrl.xsl" "-o:$out/PEPPOL-EN16931-$1.xsl"
      }
      compile UBL ${ubl}
      compile CII ${cii}
    '';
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
    # It is made for TypeScript 5 and brings that along. TypeScript 7 is a language server itself.
    lsp.enable = false;
  };

  packages = [
    pkgs.git
    pkgs.nixfmt
    # hb-subset cuts the fonts for the demo, which everyone has to load who prints in it.
    pkgs.harfbuzz.dev
    # The tests check electronic invoices against the published schemas and rules, and their PDF against PDF/A.
    pkgs.libxml2.bin
    saxon
    pkgs.verapdf
  ];

  services.postgres = {
    enable = true;
    package = pkgs.postgresql_18;
    initialDatabases = [
      { name = "wsctl"; }
      { name = "wsctl_test"; }
    ];
    # What is in here can be made again, so nobody waits until it is on the disk. The tests make a database each.
    settings = {
      fsync = false;
      full_page_writes = false;
      synchronous_commit = false;
    };
  };

  services.mailpit.enable = true;

  env = {
    FONTCONFIG_FILE = pkgs.makeFontsConf { fontDirectories = [ fonts ]; };
    PLAYWRIGHT_BROWSERS_PATH = "${playwrightBrowsers}";
    # The version of playwright-core that these browsers belong to.
    PLAYWRIGHT_VERSION = pkgs.playwright-driver.version;
    PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD = "1";
    PLAYWRIGHT_SKIP_VALIDATE_HOST_REQUIREMENTS = "true";
    # WebKit draws nothing without EGL, whose driver no other system than NixOS has where Nix looks for it. This one needs
    # no graphics card.
    __EGL_VENDOR_LIBRARY_FILENAMES = "${pkgs.mesa}/share/glvnd/egl_vendor.d/50_mesa.json";

    # Node.js keeps here what it has compiled. The program starts in half the time with it.
    NODE_COMPILE_CACHE = "${config.env.DEVENV_STATE}/node";

    WSCTL_DATABASE_URL = "postgres:///wsctl?host=${config.env.PGHOST}";
    WSCTL_TEST_DATABASE_URL = "postgres:///wsctl_test?host=${config.env.PGHOST}";
    WSCTL_SECRET_KEY = "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=";
    WSCTL_FONTS = "${fonts}/share/fonts";
    PEPPOL_RULES = "${peppolRules}";
    WSCTL_DATA_DIR = "${config.env.DEVENV_STATE}/wsctl";
    WSCTL_URL = "http://localhost:${toString http}";
    WSCTL_SMTP_HOST = "127.0.0.1";
    WSCTL_SMTP_PORT = toString smtp;
    WSCTL_SMTP_TLS = "none";
    WSCTL_MAIL_FROM = "wsctl@example.com";
  };

  # The tests start what they need besides the database by themselves.
  processes.mailpit.start.enable = !config.devenv.isTesting;

  processes.vite = {
    start.enable = !config.devenv.isTesting;
    exec = "exec pnpm vite --port ${toString vite} --strictPort";
    ports.http.allocate = 5173;
  };

  processes.wsctl = {
    start.enable = !config.devenv.isTesting;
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

  # Only what takes no time: types and lint take minutes and gigabytes, and CI runs them on every push.
  git-hooks.hooks.check = {
    enable = true;
    entry = "pnpm fmt:check";
    pass_filenames = false;
  };

  # Where the tests are spread over several machines, this names the part of one.
  enterTest = "pnpm test $WSCTL_TEST_ARGS";
}
