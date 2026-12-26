import { assert, layer } from "@effect/vitest";
import { Domain, type Panel } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Option, Redacted, Schema, String } from "effect";

import { cpanel } from "../src/CPanel.ts";

const { account, givePassword, play, server } = Panels;

const accepted = (data = "{}"): Reply => ({
  body: `{"metadata":{"version":1,"result":1,"reason":"OK"},"data":${data}}`,
});
const denied = (reason: string): Reply => ({
  body: `{"metadata":{"version":1,"result":0,"reason":"${reason}"}}`,
});

const nobody = accepted('{"acct":[]}');
const listed = (email: string, suspended: 0 | 1) =>
  accepted(`{"acct":[{"user":"joshop","domain":"example.com","email":"${email}","suspended":${suspended}}]}`);
const active = listed("jo@example.org", 0);
const suspended = listed("jo@example.org", 1);

const lookup = [
  "listaccts",
  { searchtype: "user", searchmethod: "exact", search: "joshop", want: "user,domain,email,suspended" },
] as const;

const product = {
  package: "reseller_basic",
  dedicatedIp: false,
  reseller: false,
  resellerAccounts: null,
  resellerDiskGigabytes: null,
  resellerTrafficGigabytes: null,
  oversell: false,
  keepDns: false,
};

/** What cPanel's own API answers that did what it was asked to. */
const done = (data: string) => accepted(`{"uapi":{"status":1,"errors":null,"data":${data}}}`);

/** What asks a function of it for the account of these tests. */
const asking = (name: string, parameters: Readonly<Record<string, string>> = {}) =>
  [
    "uapi_cpanel",
    { "cpanel.user": "joshop", "cpanel.module": "Email", "cpanel.function": name, ...parameters },
  ] as const;

/** The backup of a day, of which WHM tells no more. */
const day = (text: string) => ({
  id: text,
  madeAt: text,
  parts: ["files", "databases", "mail"],
  megabytes: null,
});

const backupsOf = ({ backups }: Panel.Panel) =>
  backups === undefined ? Effect.die("There are no backups.") : Effect.succeed(backups);

const mailOf = ({ mail }: Panel.Panel) => (mail === undefined ? Effect.die("There is no mail.") : Effect.succeed(mail));

const open = (answers: Readonly<Record<string, Reply>>, settings: Schema.Json = product) =>
  Effect.gen(function* () {
    const { calls, driver } = yield* play(cpanel, answers);
    return { calls, panel: yield* driver.open(server, settings) };
  });

/** What an account is made with of the language that it is to have. */
const saidOf = (language: Domain.Language) =>
  Effect.gen(function* () {
    const { calls, panel } = yield* open({ createacct: accepted() });
    yield* panel.create({ ...account, owner: { ...account.owner, language } });
    return Array.map(yield* calls, ([, parameters]) => parameters["language"]);
  });

layer(database())("cPanel", (it) => {
  it.effect("signs in with a token, at the usual port, to a server with a valid certificate", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* play(cpanel, { version: accepted('{"version":"11.118.0.5"}') });
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url.href, "https://panel.example.net:2087/json-api/version?api.version=1");
      assert.strictEqual(request?.headers["authorization"], "whm reseller:TOKEN123");
      assert.isTrue(request?.isVerified);
    }),
  );

  it.effect("goes to another port and takes any certificate if it is told to", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* play(cpanel, { version: accepted('{"version":"11.118.0.5"}') });
      yield* driver.test({ ...server, port: 8443, verified: false });
      const [request] = yield* received;
      assert.strictEqual(request?.url.host, "panel.example.net:8443");
      assert.isFalse(request?.isVerified);
    }),
  );

  it.effect("tells a wrong token from a server that makes no sense", () =>
    Effect.gen(function* () {
      const closed = yield* play(cpanel, { version: { status: 403, body: "<html>Access denied</html>" } });
      assert.deepStrictEqual(yield* failureOf(closed.driver.test(server)), {
        reason: "Refused",
        detail: "WHM does not accept the user or the token.",
      });
      const broken = yield* play(cpanel, { version: { status: 502, body: "<html>Bad gateway</html>" } });
      assert.strictEqual((yield* failureOf(broken.driver.test(server))).reason, "Unreachable");
      const other = yield* play(cpanel, { version: accepted() });
      assert.strictEqual((yield* failureOf(other.driver.test(server))).reason, "Unreachable");
    }),
  );

  it.effect("tells the language of the account, if cPanel brings it along", () =>
    Effect.gen(function* () {
      assert.deepStrictEqual(yield* saidOf("ja"), ["ja"]);
      assert.deepStrictEqual(yield* saidOf("fr"), [undefined]);
    }),
  );

  it.effect("creates an account", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ createacct: accepted() });
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: {} });
      assert.deepStrictEqual(yield* calls, [
        [
          "createacct",
          {
            username: "joshop",
            domain: "example.com",
            password: "s3cret&=x",
            plan: "reseller_basic",
            contactemail: "jo@example.org",
            language: "en",
          },
        ],
      ]);
    }),
  );

  it.effect("gives an account what the product has, and first what was chosen", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open(
        { createacct: accepted(), changepackage: accepted(), setresellerlimits: accepted() },
        { ...product, dedicatedIp: true, reseller: true, resellerAccounts: 50 },
      );
      const chosen: Panel.Account = { ...account, options: { package: "reseller_pro" } };
      yield* panel.create(chosen);
      yield* panel.change(chosen);
      yield* panel.change(account);
      const [[, created] = [], ...rest] = yield* calls;
      assert.deepInclude(created, { plan: "reseller_pro", ip: "y", reseller: "1" });
      const limited = [
        "setresellerlimits",
        {
          user: "joshop",
          enable_account_limit: "1",
          account_limit: "50",
          enable_resource_limits: "0",
          enable_overselling: "0",
          enable_overselling_diskspace: "0",
          enable_overselling_bandwidth: "0",
        },
      ] as const;
      assert.deepStrictEqual(rest, [
        limited,
        ["changepackage", { user: "joshop", pkg: "reseller_pro" }],
        limited,
        ["changepackage", { user: "joshop", pkg: "reseller_basic" }],
        limited,
      ]);
    }),
  );

  it.effect("lets a reseller have disk and traffic in all, and sell more of it if the product says so", () =>
    Effect.gen(function* () {
      const settings = { ...product, reseller: true, resellerDiskGigabytes: 100, resellerTrafficGigabytes: 1000 };
      const { calls, panel } = yield* open(
        { createacct: accepted(), setresellerlimits: accepted() },
        { ...settings, oversell: true },
      );
      yield* panel.create(account);
      const [, [, limited] = []] = yield* calls;
      assert.deepStrictEqual(limited, {
        user: "joshop",
        enable_account_limit: "0",
        enable_resource_limits: "1",
        diskspace_limit: "102400",
        bandwidth_limit: "1024000",
        enable_overselling: "1",
        enable_overselling_diskspace: "1",
        enable_overselling_bandwidth: "1",
      });
      const halfLimited = { ...settings, resellerTrafficGigabytes: null };
      assert.isFalse(Schema.is(cpanel.settings)(halfLimited));
      // Nobody is asked for the limits of an account that is no reseller, so nothing can be wrong with them.
      assert.isTrue(Schema.is(cpanel.settings)({ ...halfLimited, reseller: false }));
    }),
  );

  it.effect("gives an account the limits of its options instead of those of its package", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({
        createacct: accepted(),
        editquota: accepted(),
        limitbw: accepted(),
        modifyacct: accepted(),
        changepackage: accepted(),
      });
      const limited: Panel.Account = {
        ...account,
        options: { disk: "2.5", traffic: "unlimited", mailboxes: "25", shell: "0", cgi: "1", cores: "4" },
      };
      yield* panel.create(limited);
      yield* panel.change(limited);
      const [, ...after] = yield* calls;
      const limits = [
        ["editquota", { user: "joshop", quota: "2560" }],
        ["limitbw", { user: "joshop", bwlimit: "unlimited" }],
        ["modifyacct", { user: "joshop", MAXPOP: "25", HASCGI: "1", HASSHELL: "0" }],
      ] as const;
      assert.deepStrictEqual(after, [
        ...limits,
        ["changepackage", { user: "joshop", pkg: "reseller_basic" }],
        ...limits,
      ]);
    }),
  );

  it.effect("refuses a limit that it cannot read, before it makes anything", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ createacct: accepted(), modifyacct: accepted() });
      const failure = yield* failureOf(panel.create({ ...account, options: { mailboxes: "many" } }));
      assert.strictEqual(failure.reason, "Refused");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("creates nothing without a domain", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ createacct: accepted() });
      assert.strictEqual((yield* failureOf(panel.create({ ...account, domain: null }))).reason, "Refused");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("finds the account that it has created already, and not someone else's", () =>
    Effect.gen(function* () {
      const reason = "This system already has an account named “joshop”.";
      const again = yield* open({ createacct: denied(reason), listaccts: active });
      assert.deepStrictEqual(yield* again.panel.create(account), { username: "joshop", data: {} });
      assert.deepStrictEqual((yield* again.calls)[1], lookup);
      assert.deepStrictEqual(yield* again.panel.earlier(account), Option.some({ username: "joshop", data: {} }));
      const refused = { reason: "Refused", detail: reason };
      const taken = yield* open({ createacct: denied(reason), listaccts: listed("someone@example.net", 0) });
      assert.deepStrictEqual(yield* failureOf(taken.panel.create(account)), refused);
      assert.deepStrictEqual(yield* taken.panel.earlier(account), Option.none());
      const missing = yield* open({ createacct: denied(reason), listaccts: nobody });
      assert.deepStrictEqual(yield* failureOf(missing.panel.create(account)), refused);
      assert.deepStrictEqual(yield* missing.panel.earlier(account), Option.none());
    }),
  );

  it.effect("suspends an account and lifts the suspension", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ suspendacct: accepted(), unsuspendacct: accepted() });
      yield* panel.suspend(account, "Überfällig: Rechnung 7");
      yield* panel.unsuspend(account);
      assert.deepStrictEqual(yield* calls, [
        ["suspendacct", { user: "joshop", reason: "Überfällig: Rechnung 7" }],
        ["unsuspendacct", { user: "joshop" }],
      ]);
    }),
  );

  it.effect("minds no suspension that is as it should be", () =>
    Effect.gen(function* () {
      const no = denied("Not possible.");
      const isSuspended = yield* open({ suspendacct: no, unsuspendacct: no, listaccts: suspended });
      yield* isSuspended.panel.suspend(account, "");
      assert.strictEqual((yield* failureOf(isSuspended.panel.unsuspend(account))).detail, "Not possible.");
      const isActive = yield* open({ suspendacct: no, unsuspendacct: no, listaccts: active });
      yield* isActive.panel.unsuspend(account);
      assert.strictEqual((yield* failureOf(isActive.panel.suspend(account, ""))).detail, "Not possible.");
    }),
  );

  it.effect("deletes an account, and does not mind if it is gone", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ removeacct: accepted() });
      yield* panel.terminate(account);
      assert.deepStrictEqual(yield* calls, [["removeacct", { username: "joshop", keepdns: "0" }]]);
      const gone = yield* open({ removeacct: denied("No such account."), listaccts: nobody });
      yield* gone.panel.terminate(account);
      const keeping = yield* open({ removeacct: accepted() }, { ...product, keepDns: true });
      yield* keeping.panel.terminate(account);
      assert.deepStrictEqual(yield* keeping.calls, [["removeacct", { username: "joshop", keepdns: "1" }]]);
    }),
  );

  it.effect("does not take an account for deleted that is there or that it may not see", () =>
    Effect.gen(function* () {
      const no = denied("You may not do this.");
      const refused = { reason: "Refused", detail: "You may not do this." };
      const kept = yield* open({ removeacct: no, listaccts: active });
      assert.deepStrictEqual(yield* failureOf(kept.panel.terminate(account)), refused);
      const hidden = yield* open({ removeacct: no, listaccts: denied("Nor this.") });
      assert.deepStrictEqual(yield* failureOf(hidden.panel.terminate(account)), refused);
      const silent = yield* open({ removeacct: no, listaccts: { status: 502, body: "" } });
      assert.strictEqual((yield* failureOf(silent.panel.terminate(account))).reason, "Unreachable");
    }),
  );

  it.effect("sets a password", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ passwd: accepted() });
      yield* givePassword(panel, account);
      assert.deepStrictEqual(yield* calls, [["passwd", { user: "joshop", password: "s3cret&=x" }]]);
    }),
  );

  it.effect("reads how much is used, in every unit", () =>
    Effect.gen(function* () {
      const usage = Effect.fnUntraced(function* (used: string, limit: string) {
        const { panel } = yield* open({
          accountsummary: accepted(`{"acct":[{"diskused":"${used}","disklimit":"${limit}"}]}`),
        });
        return yield* panel.usage?.(account) ?? Effect.die("There is no usage.");
      });
      const unknown = { trafficMegabytes: null, trafficLimit: null };
      assert.deepStrictEqual(yield* usage("150M", "2G"), { diskMegabytes: 150, diskLimit: 2048, ...unknown });
      assert.deepStrictEqual(yield* usage("0M", "unlimited"), { diskMegabytes: 0, diskLimit: null, ...unknown });
      assert.deepStrictEqual(yield* usage("2048K", "1.5G"), { diskMegabytes: 2, diskLimit: 1536, ...unknown });
      assert.deepStrictEqual(yield* usage("100", "1T"), { diskMegabytes: 100, diskLimit: 1_048_576, ...unknown });
      yield* Effect.forEach(["", "M", "-1M", "NaN", "Infinity", "lots"], (nonsense) =>
        Effect.map(failureOf(usage(nonsense, "1G")), ({ reason }) => assert.strictEqual(reason, "Unreachable")),
      );
    }),
  );

  it.effect("lists all accounts, and tells those of resellers", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(cpanel, {
        listaccts: accepted(
          '{"acct":[' +
            '{"user":"joshop","domain":"example.com","email":"jo@example.org","plan":"reseller_basic",' +
            '"ip":"192.0.2.10","suspended":0,"unix_startdate":1700000000,"owner":"root"},' +
            '{"user":"bo","domain":"bo.example","email":"*unknown*","plan":"agency_small",' +
            '"ip":"192.0.2.11","suspended":1,"unix_startdate":1600000000,"owner":"agency"}]}',
        ),
      });
      const all = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.deepStrictEqual(yield* calls, [
        ["listaccts", { want: "user,domain,email,plan,ip,suspended,unix_startdate,owner" }],
      ]);
      assert.deepStrictEqual(all, [
        {
          id: "joshop",
          username: "joshop",
          domain: Domain.HostName.make("example.com"),
          name: "",
          company: "",
          email: Domain.Email.make("jo@example.org"),
          plan: "reseller_basic",
          ip: "192.0.2.10",
          suspended: false,
          since: Domain.CalendarDate.make("2023-11-14"),
          reseller: null,
          data: {},
        },
        {
          id: "bo",
          username: "bo",
          domain: Domain.HostName.make("bo.example"),
          name: "",
          company: "",
          email: null,
          plan: "agency_small",
          ip: "192.0.2.11",
          suspended: true,
          since: Domain.CalendarDate.make("2020-09-13"),
          reseller: "agency",
          data: {},
        },
      ]);
    }),
  );

  it.effect("signs a customer in", () =>
    Effect.gen(function* () {
      const login = Effect.fnUntraced(function* (url: string) {
        const { calls, panel } = yield* open({ create_user_session: accepted(`{"url":"${url}"}`) });
        const link = yield* panel.login?.(account, null) ?? Effect.die("There is no login.");
        assert.deepStrictEqual(yield* calls, [["create_user_session", { user: "joshop", service: "cpaneld" }]]);
        return link.href;
      });
      const url = "https://panel.example.net:2083/cpsess1/login/?session=joshop%3Ax";
      assert.strictEqual(yield* login(url), url);
      assert.strictEqual((yield* failureOf(login("javascript:alert(1)"))).reason, "Unreachable");
      assert.strictEqual((yield* failureOf(login("/login"))).reason, "Unreachable");
    }),
  );

  it.effect("signs a customer in to a part of cPanel, or to webmail", () =>
    Effect.gen(function* () {
      const url = "https://panel.example.net:2083/cpsess1/login/?session=joshop%3Ax";
      const { calls, panel } = yield* open({ create_user_session: accepted(`{"url":"${url}"}`) });
      const login = (to: Panel.Shortcut) => panel.login?.(account, to) ?? Effect.die("There is no login.");
      yield* login("mail");
      yield* login("webmail");
      assert.deepStrictEqual(yield* calls, [
        ["create_user_session", { user: "joshop", service: "cpaneld", app: "Email_Accounts" }],
        ["create_user_session", { user: "joshop", service: "webmaild" }],
      ]);
    }),
  );

  it.effect("makes a mailbox through WHM with cPanel's own API, and says why cPanel refuses one", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ uapi_cpanel: done('"info+example.com"') });
      const mailbox = {
        name: "info",
        password: Redacted.make("a long secret phrase"),
        quotaMegabytes: null,
        tells: null,
      };
      yield* (yield* mailOf(panel)).addMailbox(account, mailbox);
      assert.deepStrictEqual(yield* calls, [
        asking("add_pop", { email: "info", domain: "example.com", password: "a long secret phrase" }),
      ]);
      const taken = accepted('{"uapi":{"status":0,"errors":["The account info@example.com already exists."]}}');
      const refusing = yield* mailOf((yield* open({ uapi_cpanel: taken })).panel);
      const failure = yield* failureOf(refusing.addMailbox(account, { ...mailbox, quotaMegabytes: 500 }));
      assert.deepStrictEqual(failure, { reason: "Refused", detail: "The account info@example.com already exists." });
    }),
  );

  it.effect("lists the mailboxes of an account without its main account, and says why cPanel refuses", () =>
    Effect.gen(function* () {
      // As cPanel documents them, with the main account among the mailboxes.
      const pops = `[
        {"email":"Main Account","login":"joshop","user":"joshop","domain":"example.com","_diskused":2097152,
          "_diskquota":0,"diskquota":"unlimited","suspended_login":0,"suspended_incoming":0,"mtime":1415894498},
        {"email":"info@example.com","login":"info@example.com","user":"info","domain":"example.com","_diskused":524288,
          "_diskquota":262144000,"diskquota":250,"txtdiskquota":250,"suspended_login":0,"suspended_incoming":0,
          "suspended_outgoing":0,"mtime":1415894498},
        {"email":"old@shop.example","login":"old@shop.example","user":"old","domain":"shop.example","_diskused":0,
          "_diskquota":0,"diskquota":"unlimited","txtdiskquota":"unlimited","suspended_login":1,"suspended_incoming":0,
          "mtime":1415894498}
      ]`;
      const { calls, panel } = yield* open({ uapi_cpanel: done(pops) });
      assert.deepStrictEqual(yield* (yield* mailOf(panel)).mailboxes(account), [
        { address: "info@example.com", usedMegabytes: 0.5, quotaMegabytes: 250, suspended: false },
        { address: "old@shop.example", usedMegabytes: 0, quotaMegabytes: null, suspended: true },
      ]);
      assert.deepStrictEqual(yield* calls, [asking("list_pops_with_disk")]);
      const refusing = yield* open({
        uapi_cpanel: accepted('{"uapi":{"status":0,"errors":["The account is suspended."],"data":null}}'),
      });
      const failure = yield* failureOf((yield* mailOf(refusing.panel)).mailboxes(account));
      assert.deepStrictEqual(failure, { reason: "Refused", detail: "The account is suspended." });
    }),
  );

  it.effect("changes the space and, if there is a new one, the password of a mailbox, and deletes it", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ uapi_cpanel: done("null") });
      const mail = yield* mailOf(panel);
      const password = Redacted.make("a long secret phrase");
      yield* mail.editMailbox(account, "info@example.com", { password: null, quotaMegabytes: null });
      yield* mail.editMailbox(account, "info@shop.example", { password, quotaMegabytes: 250 });
      yield* mail.removeMailbox(account, "info@shop.example");
      const other = { email: "info", domain: "shop.example" };
      assert.deepStrictEqual(yield* calls, [
        asking("edit_pop_quota", { email: "info", domain: "example.com", quota: "0" }),
        asking("edit_pop_quota", { ...other, quota: "250" }),
        asking("passwd_pop", { ...other, password: "a long secret phrase" }),
        asking("delete_pop", other),
      ]);
    }),
  );

  it.effect("lists what is forwarded to addresses alone, and makes new forwards before it deletes old ones", () =>
    Effect.gen(function* () {
      const forwarders = `[
        {"dest":"team@example.com","forward":"mira@example.org","html_dest":"team@example.com"},
        {"dest":"robot@example.com","forward":"|/home/joshop/bin/answer"},
        {"dest":"nobody@example.com","forward":":fail: No such person"}
      ]`;
      const listing = yield* open({ uapi_cpanel: done(forwarders) });
      const old = { mailbox: "team", target: Domain.Email.make("mira@example.org") };
      assert.deepStrictEqual(yield* (yield* mailOf(listing.panel)).forwards(account), [old]);
      assert.deepStrictEqual(yield* listing.calls, [asking("list_forwarders", { domain: "example.com" })]);
      const { calls, panel } = yield* open({ uapi_cpanel: done("null") });
      const next = { mailbox: "team", target: Domain.Email.make("noor@example.org") };
      yield* (yield* mailOf(panel)).changeForwards(account, { added: [next], removed: [old] });
      assert.deepStrictEqual(yield* calls, [
        asking("add_forwarder", { domain: "example.com", email: "team", fwdopt: "fwd", fwdemail: next.target }),
        asking("delete_forwarder", { address: "team@example.com", forwarder: old.target }),
      ]);
    }),
  );

  it.effect("tells and changes what becomes of mail to addresses that nobody has", () =>
    Effect.gen(function* () {
      const told = (value: string) =>
        Effect.gen(function* () {
          const quoted = String.replaceAll('"', '\\"')(value);
          const all = `[
            {"domain":"shop.example","defaultaddress":":blackhole:"},
            {"domain":"example.com","defaultaddress":"${quoted}"}
          ]`;
          const { calls, panel } = yield* open({ uapi_cpanel: done(all) });
          const unmatched = yield* (yield* mailOf(panel)).unmatched(account);
          assert.deepStrictEqual(yield* calls, [asking("list_default_address", { user: "joshop" })]);
          return unmatched;
        });
      assert.deepStrictEqual(yield* told('":fail: No Such User Here"'), { _tag: "Refused" });
      assert.deepStrictEqual(yield* told(":blackhole:"), { _tag: "Discarded" });
      assert.deepStrictEqual(yield* told("info@example.com"), { _tag: "Kept", mailbox: "info@example.com" });
      // The main account of cPanel and programs are nothing that customers choose here.
      assert.isNull(yield* told("joshop"));
      assert.isNull(yield* told('"|/home/joshop/bin/answer@night"'));
      const { calls, panel } = yield* open({ uapi_cpanel: done("null") });
      const mail = yield* mailOf(panel);
      yield* mail.setUnmatched(account, { _tag: "Refused" });
      yield* mail.setUnmatched(account, { _tag: "Discarded" });
      yield* mail.setUnmatched(account, { _tag: "Kept", mailbox: "info@example.com" });
      const domain = "example.com";
      assert.deepStrictEqual(yield* calls, [
        asking("set_default_address", { domain, fwdopt: "fail", failmsgs: "No such person at this address" }),
        asking("set_default_address", { domain, fwdopt: "blackhole" }),
        asking("set_default_address", { domain, fwdopt: "fwd", fwdemail: "info@example.com" }),
      ]);
    }),
  );

  it.effect("tells the days of which the server has a backup of the account", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({
        backup_set_list: accepted(
          '{"backup_set":[{"user":"other","backup_date":["2025-01-12"]},{"user":"joshop","backup_date":["2025-01-13","2025-01-14T00:00:00.000Z"]}]}',
        ),
      });
      const backups = yield* backupsOf(panel);
      assert.deepStrictEqual<unknown>(yield* backups.all(account), {
        backups: [day("2025-01-13"), day("2025-01-14")],
        most: null,
      });
      // The files bring back the password of the account, and so they never come back without it.
      assert.includeMembers([...backups.passwords], [...backups.always]);
      assert.deepStrictEqual(yield* calls, [["backup_set_list", {}]]);
    }),
  );

  it.effect("puts an account into the queue of what is restored once, and knows when that is over", () =>
    Effect.gen(function* () {
      const state = (pending: string) => accepted(`{"active":[],"completed":[],"is_active":0,"pending":[${pending}]}`);
      const task = '{"user":"joshop","restore_point":"2025-01-13T00:00:00.000Z","options":{"mysql":0}}';
      const others = { restore_queue_add_task: accepted(), restore_queue_activate: accepted() };
      const { calls, panel } = yield* open({ ...others, restore_queue_state: state("") });
      yield* (yield* backupsOf(panel)).restore(account, "2025-01-13", ["files", "mail"]);
      assert.deepStrictEqual(yield* calls, [
        ["restore_queue_state", {}],
        [
          "restore_queue_add_task",
          { user: "joshop", restore_point: "2025-01-13", mysql: "0", mail_config: "1", subdomains: "1", give_ip: "0" },
        ],
        ["restore_queue_activate", {}],
      ]);
      const again = yield* open({ ...others, restore_queue_state: state(task) });
      yield* (yield* backupsOf(again.panel)).restore(account, "2025-01-13", ["files", "mail"]);
      assert.deepStrictEqual(
        Array.map(yield* again.calls, ([name]) => name),
        ["restore_queue_state", "restore_queue_activate"],
      );

      const since = DateTime.makeUnsafe("2025-01-15T12:00:00Z");
      const outcome = (pending: string, finished: string) =>
        Effect.gen(function* () {
          const asked = yield* open({
            restore_queue_state: state(pending),
            restore_queue_list_completed: accepted(`{"restore_job":[${finished}]}`),
          });
          return yield* (yield* backupsOf(asked.panel)).restored(account, "2025-01-13", since);
        });
      const ended = (at: string, result: number) =>
        `{"restore_job":${task},"status_info":{"finished":"${DateTime.toEpochMillis(DateTime.makeUnsafe(at)) / 1000}","result":${result}}}`;
      const byScript = '{"restore_job":{"options":{}},"status_info":{"finished":"1736942700","result":1}}';
      assert.strictEqual(yield* outcome(task, ""), "running");
      assert.strictEqual(yield* outcome("", ended("2025-01-14T12:00:00Z", 1)), "running");
      assert.strictEqual(yield* outcome("", `${byScript},${ended("2025-01-15T12:03:00Z", 1)}`), "done");
      assert.strictEqual(yield* outcome("", ended("2025-01-15T12:03:00Z", 2)), "done");
      assert.strictEqual(yield* outcome("", ended("2025-01-15T12:03:00Z", 0)), "failed");
    }),
  );

  it.effect("signs staff in to WHM as its own user", () =>
    Effect.gen(function* () {
      const url = "https://panel.example.net:2087/cpsess2/login/?session=reseller%3Ay";
      const { calls, driver } = yield* play(cpanel, { create_user_session: accepted(`{"url":"${url}"}`) });
      const link = yield* driver.signIn?.(server, "198.51.100.7") ?? Effect.die("There is no sign-in.");
      assert.strictEqual(link.href, url);
      assert.deepStrictEqual(yield* calls, [["create_user_session", { user: "reseller", service: "whostmgrd" }]]);
    }),
  );

  it.effect("puts links back to wsctl into an account, and leaves those of others", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({
        list_integration_links: accepted(
          '{"links":[{"app":"billing_tickets"},{"app":"billing_invoices"},{"app":"forum"}]}',
        ),
        remove_integration_link: accepted(),
        create_integration_link: accepted(),
      });
      const entrance = new URL("https://my.example/panel/entrance");
      yield* (
        panel.links?.(account, [
          {
            name: "invoices",
            kind: "billing",
            label: "Invoices",
            page: new URL("https://my.example/invoices"),
            entrance,
            token: Redacted.make("T1"),
          },
          {
            name: "upgrade",
            kind: "upgrade",
            label: "More room",
            page: new URL("https://my.example/services/1/upgrade"),
            entrance,
            token: Redacted.make("T2"),
          },
        ]) ?? Effect.die("There are no links.")
      );
      const made = (app: string, implements_: string, label: string, order: string, url: string, token: string) =>
        [
          "create_integration_link",
          {
            user: "joshop",
            app,
            implements: implements_,
            label,
            order,
            url,
            autologin_token_url: entrance.href,
            token,
            subscriber_unique_id: account.id,
          },
        ] as const;
      assert.deepStrictEqual(yield* calls, [
        ["list_integration_links", { user: "joshop" }],
        ["remove_integration_link", { user: "joshop", app: "billing_tickets" }],
        made("billing_invoices", "billing", "Invoices", "1", "https://my.example/invoices", "T1"),
        made("billing_upgrade", "upgrade", "More room", "2", "https://my.example/services/1/upgrade", "T2"),
      ]);
    }),
  );

  it.effect("tells the name servers that are set up in WHM", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(cpanel, {
        get_nameserver_config: accepted('{"nameservers":["ns1.example.net","ns2.example.net","",""]}'),
      });
      const nameservers = yield* driver.nameservers?.(server) ?? Effect.die("It tells none.");
      assert.deepStrictEqual(yield* calls, [["get_nameserver_config", {}]]);
      assert.deepStrictEqual(nameservers, [
        Domain.HostName.make("ns1.example.net"),
        Domain.HostName.make("ns2.example.net"),
      ]);
    }),
  );

  it.effect("tells its packages with what they allow, however WHM writes that", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(cpanel, {
        listpkgs: accepted(
          '{"pkg":[' +
            '{"name":"reseller_basic","QUOTA":"10240","BWLIMIT":102400,"MAXADDON":"0","MAXPOP":5,"MAXSQL":"1"},' +
            '{"name":"reseller_gold","QUOTA":0,"BWLIMIT":"unlimited","MAXADDON":"unlimited","MAXPOP":null}]}',
        ),
      });
      const packages = yield* driver.packages?.(server) ?? Effect.die("There are no packages.");
      assert.deepStrictEqual(yield* calls, [["listpkgs", {}]]);
      assert.deepStrictEqual(packages, [
        // The main domain of an account is none of those that are added.
        { name: "reseller_basic", limits: { disk: 10240, traffic: 102400, websites: 1, mailboxes: 5, databases: 1 } },
        {
          name: "reseller_gold",
          limits: { disk: null, traffic: null, websites: null, mailboxes: null, databases: undefined },
        },
      ]);
    }),
  );
});
