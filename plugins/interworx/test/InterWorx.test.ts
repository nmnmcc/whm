import { assert, layer } from "@effect/vitest";
import { Domain, Xml } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Received, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Exit, Option, Predicate, Record, Redacted, type Schema, String } from "effect";
import type { Xml as Encoding } from "effect/encoding";

import { interworx } from "../src/InterWorx.ts";

const { account, givePassword, play, server } = Panels;

const isList = (value: Schema.Json): value is Schema.JsonArray => Array.isArray(value);

const valuesOf = (items: ReadonlyArray<Schema.Json>): string =>
  Array.join(
    Array.map(items, (item) => `<value>${encoded(item)}</value>`),
    "",
  );

/** A value in XML-RPC, as InterWorx would write it. */
const encoded = (value: Schema.Json): string => {
  if (value === null) return "<nil/>";
  if (Predicate.isString(value)) return `<string>${String.replaceAll("&", "&amp;")(value)}</string>`;
  if (Predicate.isBoolean(value)) return `<boolean>${value ? 1 : 0}</boolean>`;
  if (Predicate.isNumber(value)) {
    if (!Number.isInteger(value)) return `<double>${value}</double>`;
    return Math.abs(value) < 2 ** 31 ? `<int>${value}</int>` : `<i8>${value}</i8>`;
  }
  if (isList(value)) return `<array><data>${valuesOf(value)}</data></array>`;
  return `<struct>${Array.join(
    Array.map(
      Record.toEntries(value),
      ([name, member]) => `<member><name>${name}</name><value>${encoded(member)}</value></member>`,
    ),
    "",
  )}</struct>`;
};

const response = (value: Schema.Json): Reply => ({
  headers: { "content-type": "text/xml" },
  body: `<?xml version="1.0" encoding="UTF-8"?>\n<methodResponse><params><param><value>${encoded(value)}</value></param></params></methodResponse>`,
});

/** An answer of an action that was done, as in the samples of the documentation. */
const done = (payload: Schema.Json = null) => response({ status: 0, payload, reply_code: 205 });
const failed = (status: number, payload: string) => response({ status, payload });

const textOf = ({ children }: Encoding.Element): string => Array.join(Array.filter(children, Predicate.isString), "");

/** What a value in a request says. */
const read = (value: Encoding.Element): unknown => {
  const [typed] = Xml.elementsIn(value);
  if (typed === undefined) return textOf(value);
  if (typed.name === "array") return Array.map(Xml.elementsIn(Xml.elementsIn(typed)[0] ?? typed), read);
  if (typed.name === "struct") {
    return Record.fromEntries(
      Array.map(Xml.elementsIn(typed), (member) => {
        const [name, inner] = Xml.elementsIn(member);
        return [name === undefined ? "" : textOf(name), inner === undefined ? undefined : read(inner)] as const;
      }),
    );
  }
  if (typed.name === "int" || typed.name === "double") return Number(textOf(typed));
  if (typed.name === "boolean") return textOf(typed) === "1";
  return textOf(typed);
};

/** The key, controller, action and input of a call. */
const callOf = ({ body }: Pick<Received, "body">) =>
  Effect.map(Effect.orDie(Xml.elementsAt(["methodCall", "params", "param", "value"], body)), (values) => {
    const [key, controller, action, input] = Array.map(values, read);
    return {
      key,
      route: Predicate.isString(controller) && Predicate.isString(action) ? `${controller} ${action}` : "",
      input,
    };
  });

/** InterWorx with answers by controller and action, as in `/nodeworx/siteworx add`. */
const playing = Effect.fnUntraced(function* (answers: Readonly<Record<string, Reply>>) {
  const { driver, received } = yield* play(interworx, (request): Reply => {
    const route = Option.getOrElse(
      Option.map(
        Option.fromNullishOr(
          /<string>(\/nodeworx\/[a-z]+)<\/string>.*?<string>([A-Za-z]+)<\/string>/.exec(request.body),
        ),
        ([, controller, action]) => `${controller} ${action}`,
      ),
      () => "",
    );
    return answers[route] ?? { status: 500, body: "" };
  });
  return {
    driver,
    received,
    calls: Effect.flatMap(received, Effect.forEach(callOf)),
  };
});

const product = { package: "Fifteens", ip: "" };

/** An account as `listAccounts` gives it in the documentation, with what differs. */
const summary = (values: Readonly<Record<string, Schema.Json>> = {}) => ({
  siteworx_id: 1,
  uniqname: "joshop",
  date_created: 1578808273,
  status: "active",
  nodeworx_id: 1,
  package_id: 3,
  nickname: "Example User",
  email: "jo@example.org",
  user_type: "master",
  domain: "example.com",
  domain_type: "master",
  storage: "0",
  storage_pct: 0.0,
  bandwidth: "0",
  bandwidth_pct: 0.0,
  max_bandwidth: "999999999",
  max_storage: "999999999",
  is_favorite: 0,
  php_version: "system-php",
  homedir: "/home/joshop",
  domainroot: "/home/joshop/example.com",
  docroot: "/home/joshop/example.com/html",
  unixuser: "joshop",
  ...values,
});

const listed = (...summaries: ReadonlyArray<Schema.Json>) => done(summaries);

/** An InterWorx that has the account of the service, unless it is told to answer otherwise. */
const open = Effect.fnUntraced(function* (answers: Readonly<Record<string, Reply>>, settings: Schema.Json = product) {
  const { calls, driver } = yield* playing({ "/nodeworx/siteworx listAccounts": listed(summary()), ...answers });
  return {
    panel: yield* driver.open(server, settings),
    routes: Effect.map(
      calls,
      Array.map(({ route }) => route),
    ),
    inputs: Effect.map(
      calls,
      Array.map(({ input, route }) => [route, input] as const),
    ),
  };
});

/** The packages of the documentation. */
const details = done([
  {
    id: "1",
    name: "Unlimited",
    OPT_STORAGE: 999999999,
    OPT_BANDWIDTH: 999999999,
    OPT_EMAIL_ALIASES: 999999999,
    OPT_EMAIL_AUTORESPONDERS: 999999999,
    OPT_EMAIL_BOXES: 999999999,
    OPT_EMAIL_GROUPS: 999999999,
    OPT_FTP_ACCOUNTS: 999999999,
    OPT_MYSQL_DBS: 999999999,
    OPT_MYSQL_DB_USERS: 999999999,
    OPT_POINTER_DOMAINS: 999999999,
    OPT_SLAVE_DOMAINS: 999999999,
    OPT_SUBDOMAINS: 999999999,
    OPT_BACKUP: true,
    OPT_CGI_ACCESS: true,
    OPT_CRONTAB: true,
    OPT_DNS_RECORDS: true,
    OPT_MAILMAN: true,
    OPT_SSL: true,
    OPT_BURSTABLE: true,
    OPT_SAVE_XFER_LOGS: true,
  },
  {
    id: "2",
    name: "Fifteens",
    OPT_STORAGE: 15,
    OPT_BANDWIDTH: 15,
    OPT_EMAIL_ALIASES: 15,
    OPT_EMAIL_AUTORESPONDERS: 15,
    OPT_EMAIL_BOXES: 15,
    OPT_EMAIL_GROUPS: 15,
    OPT_FTP_ACCOUNTS: 15,
    OPT_MYSQL_DBS: 15,
    OPT_MYSQL_DB_USERS: 15,
    OPT_POINTER_DOMAINS: 15,
    OPT_SLAVE_DOMAINS: 15,
    OPT_SUBDOMAINS: 15,
    OPT_BACKUP: true,
    OPT_CGI_ACCESS: true,
    OPT_CRONTAB: true,
    OPT_DNS_RECORDS: true,
    OPT_MAILMAN: false,
    OPT_SSL: true,
    OPT_BURSTABLE: true,
    OPT_SAVE_XFER_LOGS: true,
  },
]);

const fifteens = {
  packagetemplate: "Fifteens",
  OPT_STORAGE: 15,
  OPT_BANDWIDTH: 15,
  OPT_SLAVE_DOMAINS: 15,
  OPT_SUBDOMAINS: 15,
  OPT_POINTER_DOMAINS: 15,
  OPT_EMAIL_BOXES: 15,
  OPT_EMAIL_ALIASES: 15,
  OPT_EMAIL_AUTORESPONDERS: 15,
  OPT_MYSQL_DBS: 15,
  OPT_FTP_ACCOUNTS: 15,
  OPT_CGI_ACCESS: 1,
  OPT_CRONTAB: 1,
  OPT_SSL: 1,
  OPT_DNS_RECORDS: 1,
  OPT_EMAIL_GROUPS: 15,
  OPT_MYSQL_DB_USERS: 15,
  OPT_BACKUP: 1,
  OPT_BURSTABLE: 1,
  OPT_SAVE_XFER_LOGS: 1,
};

const lookedUp = ["/nodeworx/siteworx listAccounts", {}] as const;

const key =
  "-----BEGIN v2 INTERWORX API KEY-----\n" +
  "MXxnJ3laaidAMm1ndTlIMEBaNVd7cFhYWnxDNUQoRDh6fkdlV3RgbUlEPyEv\n" +
  "BTW01bmRUbElNRUJhTlZkN2NGaFlXbnhETlVRb1JEaDZma2RsVjNSZ2JVbEV\n" +
  "ST1YYm9zSjV1Ql0lMVxoel1RW0lrN28=\n" +
  "-----END v2 INTERWORX API KEY-----";

const version = { "/nodeworx/overview listVersion": done({ version: "8.2.15-3239" }) };

layer(database())("InterWorx", (it) => {
  it.effect("calls iworx.route with the email and the password of a NodeWorx user", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* playing(version);
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url.href, "https://panel.example.net:2443/xmlrpc");
      assert.strictEqual(request?.headers["content-type"], "text/xml");
      assert.strictEqual(
        request?.body,
        '<?xml version="1.0" encoding="UTF-8"?><methodCall><methodName>iworx.route</methodName><params>' +
          "<param><value><struct><member><name>email</name><value><string>reseller</string></value></member>" +
          "<member><name>password</name><value><string>TOKEN123</string></value></member></struct></value></param>" +
          "<param><value><string>/nodeworx/overview</string></value></param>" +
          "<param><value><string>listVersion</string></value></param>" +
          "<param><value><struct></struct></value></param></params></methodCall>",
      );
      assert.isTrue(request?.isVerified);
    }),
  );

  it.effect("signs in with an API key alone, and puts back the line breaks that a field of one line takes out", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* playing(version);
      yield* driver.test({ ...server, username: "", secret: Redacted.make(key) });
      yield* driver.test({ ...server, username: "", secret: Redacted.make(String.replaceAll("\n", "")(key)) });
      yield* driver.test({ ...server, port: 2444, verified: false, username: "", secret: Redacted.make(` ${key}\n`) });
      assert.deepStrictEqual(
        Array.map(yield* calls, (call) => call.key),
        [key, key, key],
      );
    }),
  );

  it.effect("goes to another port, and takes any certificate if it is told to", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* playing(version);
      yield* driver.test({ ...server, port: 2444, verified: false });
      const [request] = yield* received;
      assert.strictEqual(request?.url.host, "panel.example.net:2444");
      assert.isFalse(request?.isVerified);
    }),
  );

  it.effect("says why it does not let wsctl in", () =>
    Effect.gen(function* () {
      const test = Effect.fnUntraced(function* (reply: Reply) {
        const { driver } = yield* playing({ "/nodeworx/overview listVersion": reply });
        return yield* failureOf(driver.test(server));
      });
      assert.deepStrictEqual(yield* test(failed(9999, "Invalid API key")), {
        reason: "Refused",
        detail: "Invalid API key (status 9999)",
      });
      assert.deepStrictEqual(yield* test(response({ status: 401, payload: null })), {
        reason: "Refused",
        detail: "InterWorx refused. (status 401)",
      });
      assert.deepStrictEqual(
        yield* test({
          body:
            '<?xml version="1.0"?>\n<methodResponse>\n  <fault>\n    <value>\n      <struct>\n' +
            "        <member><name>faultCode</name><value><int>4</int></value></member>\n" +
            "        <member><name>faultString</name><value>Too many parameters.</value></member>\n" +
            "      </struct>\n    </value>\n  </fault>\n</methodResponse>\n",
        }),
        { reason: "Refused", detail: "Too many parameters. (fault 4)" },
      );
      assert.deepStrictEqual(yield* test(failed(507, "Server is in maintenance mode, try again later")), {
        reason: "Unreachable",
        detail: "Server is in maintenance mode, try again later (status 507)",
      });
    }),
  );

  it.effect.each([
    ["", "The answer makes no sense."],
    ["<html></html>", "The answer makes no sense."],
    ["<methodResponse><params></params></methodResponse>", "The answer makes no sense."],
    [
      "<methodResponse><params><param><value><int>x</int></value></param></params></methodResponse>",
      "The answer makes no sense.",
    ],
    [
      "<methodResponse><params><param><value><dict/></value></param></params></methodResponse>",
      "The answer makes no sense.",
    ],
    [response({ payload: "no status" }).body, "The answer makes no sense."],
    [done({ release: "8.2" }).body, "The answer makes no sense."],
  ] as const)("is not understood when it answers %j", ([body, detail]) =>
    Effect.gen(function* () {
      const { driver } = yield* playing({ "/nodeworx/overview listVersion": { body } });
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), { reason: "Unreachable", detail });
    }),
  );

  it.effect("reads answers that are laid out over lines, and values without a type", () =>
    Effect.gen(function* () {
      const { driver } = yield* playing({
        "/nodeworx/overview listVersion": {
          body:
            '<?xml version="1.0"?>\n<methodResponse>\n <params>\n  <param>\n   <value>\n    <struct>\n' +
            "     <member>\n      <name>status</name>\n      <value><i4>0</i4></value>\n     </member>\n" +
            "     <member>\n      <name>payload</name>\n      <value><struct><member><name>version</name>" +
            "<value>8.2.15-3239</value></member></struct></value>\n     </member>\n" +
            "    </struct>\n   </value>\n  </param>\n </params>\n</methodResponse>\n",
        },
      });
      yield* driver.test(server);
    }),
  );

  it.effect("may be out of order", () =>
    Effect.gen(function* () {
      const { driver } = yield* playing({ "/nodeworx/overview listVersion": { status: 502, body: "<html></html>" } });
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), {
        reason: "Unreachable",
        detail: "InterWorx answered with status 502.",
      });
    }),
  );
});

layer(database())("A SiteWorx account", (it) => {
  const creation = {
    master_domain: "example.com",
    master_domain_ipv4: "192.0.2.10",
    uniqname: "joshop",
    email: "jo@example.org",
    password: "s3cret&=x",
    confirm_password: "s3cret&=x",
    nickname: "Jo",
    language: "en-us",
    ...fifteens,
  };

  it.effect("is made with all limits of its package", () =>
    Effect.gen(function* () {
      const { inputs, panel } = yield* open({
        "/nodeworx/packages listDetails": details,
        "/nodeworx/siteworx add": done(),
      });
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: {} });
      assert.deepStrictEqual(yield* inputs, [
        ["/nodeworx/packages listDetails", {}],
        ["/nodeworx/siteworx add", creation],
      ]);
    }),
  );

  it.effect("has the address of its product, the package that was chosen and the limits of its options", () =>
    Effect.gen(function* () {
      const { inputs, panel } = yield* open(
        { "/nodeworx/packages listDetails": details, "/nodeworx/siteworx add": done() },
        { package: "Fifteens", ip: "192.0.2.21" },
      );
      yield* panel.create({
        ...account,
        owner: { ...account.owner, name: "", language: "ja" },
        options: { package: "Unlimited", disk: "2", traffic: "1.5", mailboxes: "unlimited", cgi: "0", ssl: "" },
      });
      const input = (yield* inputs)[1]?.[1];
      assert.deepInclude(input, {
        master_domain_ipv4: "192.0.2.21",
        packagetemplate: "Unlimited",
        OPT_STORAGE: 2048,
        OPT_BANDWIDTH: 1.5,
        OPT_EMAIL_BOXES: 999999999,
        OPT_CGI_ACCESS: 0,
        OPT_SSL: 1,
        OPT_EMAIL_GROUPS: 999999999,
      });
      assert.notProperty(input, "nickname");
      assert.notProperty(input, "language");
    }),
  );

  it.effect("is made in no other way", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* playing({
        "/nodeworx/packages listDetails": details,
        "/nodeworx/siteworx add": done(),
      });
      const panel = yield* driver.open(server, product);
      assert.deepStrictEqual(yield* failureOf(panel.create({ ...account, domain: null })), {
        reason: "Refused",
        detail: "An account of InterWorx needs a domain.",
      });
      const nowhere = yield* driver.open({ ...server, ip: "" }, product);
      assert.strictEqual((yield* failureOf(nowhere.create(account))).reason, "Refused");
      assert.deepStrictEqual(yield* failureOf(panel.create({ ...account, options: { disk: "lots" } })), {
        reason: "Refused",
        detail: "The option disk says lots, where the panel needs a number or unlimited.",
      });
      assert.deepStrictEqual(yield* received, []);
      assert.deepStrictEqual(yield* failureOf(panel.create({ ...account, options: { package: "Gold" } })), {
        reason: "Refused",
        detail: "InterWorx has no package Gold.",
      });
      assert.strictEqual((yield* received).length, 1);
    }),
  );

  it.effect("is found if it was made already and the answer got lost, and not if it is someone else's", () =>
    Effect.gen(function* () {
      const create = Effect.fnUntraced(function* (accounts: Reply) {
        const { panel, routes } = yield* open({
          "/nodeworx/packages listDetails": details,
          "/nodeworx/siteworx add": failed(902, "Domain already exists"),
          "/nodeworx/siteworx listAccounts": accounts,
        });
        const found = yield* open({ "/nodeworx/siteworx listAccounts": accounts });
        const left = yield* found.panel.earlier(account);
        const created = yield* Effect.exit(panel.create(account));
        assert.deepStrictEqual(left, Exit.isSuccess(created) ? Option.some(created.value) : Option.none());
        assert.deepStrictEqual(yield* routes, [
          "/nodeworx/packages listDetails",
          "/nodeworx/siteworx add",
          "/nodeworx/siteworx listAccounts",
        ]);
        return yield* created;
      });
      assert.deepStrictEqual(yield* create(listed(summary())), { username: "joshop", data: {} });
      const refusal = { reason: "Refused", detail: "Domain already exists (status 902)" };
      assert.deepStrictEqual(yield* failureOf(create(listed(summary({ uniqname: "examplec" })))), refusal);
      assert.deepStrictEqual(yield* failureOf(create(listed())), refusal);
    }),
  );

  it.effect("is suspended with the reason, and reactivated", () =>
    Effect.gen(function* () {
      const { inputs, panel } = yield* open({
        "/nodeworx/siteworx suspend": done(),
        "/nodeworx/siteworx unsuspend": done(),
      });
      yield* panel.suspend(account, "Overdue");
      yield* panel.suspend(account, "");
      yield* panel.unsuspend(account);
      assert.deepStrictEqual(yield* inputs, [
        lookedUp,
        ["/nodeworx/siteworx suspend", { domain: ["example.com"], message: "Overdue" }],
        lookedUp,
        ["/nodeworx/siteworx suspend", { domain: ["example.com"] }],
        lookedUp,
        ["/nodeworx/siteworx unsuspend", { domain: ["example.com"] }],
      ]);
    }),
  );

  it.effect("is suspended or reactivated already if InterWorx says so", () =>
    Effect.gen(function* () {
      const suspended = listed(summary({ status: "inactive" }));
      const again = yield* open({
        "/nodeworx/siteworx suspend": failed(1001, "Domain already suspended"),
        "/nodeworx/siteworx unsuspend": failed(1101, "Domain already unsuspended"),
        "/nodeworx/siteworx listAccounts": suspended,
      });
      yield* again.panel.suspend(account, "Overdue");
      assert.deepStrictEqual(yield* failureOf(again.panel.unsuspend(account)), {
        reason: "Refused",
        detail: "Domain already unsuspended (status 1101)",
      });
      const active = yield* open({
        "/nodeworx/siteworx unsuspend": failed(1101, "Domain already unsuspended"),
        "/nodeworx/siteworx listAccounts": listed(summary()),
      });
      yield* active.panel.unsuspend(account);
    }),
  );

  it.effect("is deleted, and is no matter if it is gone", () =>
    Effect.gen(function* () {
      const { inputs, panel } = yield* open({ "/nodeworx/siteworx delete": done() });
      yield* panel.terminate(account);
      assert.deepStrictEqual(yield* inputs, [
        lookedUp,
        ["/nodeworx/siteworx delete", { domain: ["example.com"], confirm_action: [1] }],
      ]);
      const gone = yield* open({ "/nodeworx/siteworx listAccounts": listed(summary({ domain: "other.example" })) });
      yield* gone.panel.terminate(account);
      assert.deepStrictEqual(yield* gone.inputs, [lookedUp]);
      const kept = yield* open({
        "/nodeworx/siteworx delete": failed(1102, "Error deleting SiteWorx account"),
        "/nodeworx/siteworx listAccounts": listed(summary()),
      });
      assert.deepStrictEqual(yield* failureOf(kept.panel.terminate(account)), {
        reason: "Refused",
        detail: "Error deleting SiteWorx account (status 1102)",
      });
    }),
  );

  it.effect("is not that of someone else with the same domain", () =>
    Effect.gen(function* () {
      const { panel, inputs } = yield* open({ "/nodeworx/siteworx listAccounts": listed(summary({ uniqname: "bo" })) });
      yield* panel.terminate(account);
      const attempts = [
        panel.suspend(account, ""),
        panel.unsuspend(account),
        panel.change(account),
        givePassword(panel, account),
        panel.usage?.(account) ?? Effect.void,
      ];
      yield* Effect.forEach(attempts, (attempt) =>
        Effect.map(failureOf(attempt), (failure) =>
          assert.deepStrictEqual(failure, {
            reason: "Refused",
            detail: "InterWorx has no account joshop with the domain of the service.",
          }),
        ),
      );
      assert.deepStrictEqual(yield* inputs, [lookedUp, ...Array.map(attempts, () => lookedUp)]);
    }),
  );

  it.effect("is given the limits of its package and its options again", () =>
    Effect.gen(function* () {
      const { inputs, panel } = yield* open({
        "/nodeworx/packages listDetails": details,
        "/nodeworx/siteworx edit": done(),
      });
      yield* panel.change({ ...account, options: { databases: "3", cron: "0" } });
      assert.deepStrictEqual(yield* inputs, [
        lookedUp,
        ["/nodeworx/packages listDetails", {}],
        ["/nodeworx/siteworx edit", { domain: "example.com", ...fifteens, OPT_MYSQL_DBS: 3, OPT_CRONTAB: 0 }],
      ]);
    }),
  );

  it.effect("gets a new password, which its FTP account shares", () =>
    Effect.gen(function* () {
      const { inputs, panel } = yield* open({ "/nodeworx/siteworx edit": done() });
      yield* givePassword(panel, account);
      assert.deepStrictEqual(yield* inputs, [
        lookedUp,
        [
          "/nodeworx/siteworx edit",
          {
            domain: "example.com",
            password: "s3cret&=x",
            confirm_password: "s3cret&=x",
            reset_passwords: ["FTP"],
          },
        ],
      ]);
    }),
  );

  it.effect("tells what it uses, in megabytes", () =>
    Effect.gen(function* () {
      const usage = Effect.fnUntraced(function* (row: Readonly<Record<string, Schema.Json>>) {
        const { panel } = yield* open({
          "/nodeworx/siteworx listBandwidthAndStorageInMB": done([
            {
              id: 2,
              domain: "other.example",
              bandwidth_used: "5.00",
              bandwidth: 1024,
              storage_used: "9.00",
              storage: "10",
            },
            { id: 1, domain: "example.com", ...row },
          ]),
        });
        return yield* panel.usage?.(account) ?? Effect.die("There is no usage.");
      });
      // As in the documentation.
      assert.deepStrictEqual(
        yield* usage({ bandwidth_used: "0.00", bandwidth: 1023999998976, storage_used: "0.00", storage: "999999999" }),
        { diskMegabytes: 0, diskLimit: null, trafficMegabytes: 0, trafficLimit: null },
      );
      assert.deepStrictEqual(
        yield* usage({ bandwidth_used: 1536.25, bandwidth: 15360, storage_used: "12.5", storage: "1024" }),
        { diskMegabytes: 12.5, diskLimit: 1024, trafficMegabytes: 1536.25, trafficLimit: 15360 },
      );
      const { panel } = yield* open({ "/nodeworx/siteworx listBandwidthAndStorageInMB": done([]) });
      assert.deepStrictEqual(yield* failureOf(panel.usage?.(account) ?? Effect.die("There is no usage.")), {
        reason: "Refused",
        detail: "InterWorx does not list the account.",
      });
    }),
  );

  it.effect("is listed with all others, and those of resellers are told apart", () =>
    Effect.gen(function* () {
      const answers = {
        "/nodeworx/users listWorkingUser": done({
          userid: 1,
          nickname: "Server Admin",
          email: "nodeworx_user@example.com",
          ismaster: true,
          status: "active",
        }),
        "/nodeworx/siteworx listAccounts": listed(
          summary({ package_id: 2 }),
          summary({
            siteworx_id: 2,
            uniqname: "bo",
            date_created: 1600000000,
            status: "inactive",
            nodeworx_id: 2,
            nickname: null,
            email: "nobody",
            domain: "bo.example",
          }),
          summary({ siteworx_id: 3, uniqname: "cy", nodeworx_id: 7, domain: "cy.example" }),
        ),
        "/nodeworx/packages listPackages": done([
          { id: "1", name: "Unlimited", options: "OPT_STORAGE=999999999", is_default: 0 },
          { id: "2", name: "Fifteens", options: "OPT_STORAGE=15", is_default: 0 },
        ]),
        "/nodeworx/reseller listResellers": done([
          { reseller_id: 1, email: "nodeworx_user@example.com", nickname: "Server Admin", status: "active" },
          { reseller_id: 2, email: "reseller@interworx.com", nickname: "Reseller Nickname", status: "active" },
        ]),
      };
      const { driver } = yield* playing(answers);
      const all = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      const shop = {
        id: "1",
        username: "joshop",
        domain: Domain.HostName.make("example.com"),
        name: "Example User",
        company: "",
        email: Domain.Email.make("jo@example.org"),
        plan: "Fifteens",
        ip: "",
        suspended: false,
        since: Domain.CalendarDate.make("2020-01-12"),
        reseller: null,
        data: {},
      };
      assert.deepStrictEqual(all, [
        shop,
        {
          id: "2",
          username: "bo",
          domain: Domain.HostName.make("bo.example"),
          name: "",
          company: "",
          email: null,
          plan: "",
          ip: "",
          suspended: true,
          since: Domain.CalendarDate.make("2020-09-13"),
          reseller: "reseller@interworx.com",
          data: {},
        },
        { ...shop, id: "3", username: "cy", domain: Domain.HostName.make("cy.example"), plan: "", reseller: "7" },
      ]);
      const alone = yield* playing({
        ...answers,
        "/nodeworx/reseller listResellers": failed(100, "Permission denied"),
      });
      const seen = yield* alone.driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.deepStrictEqual(
        Array.map(seen, ({ reseller }) => reseller),
        [null, "2", "7"],
      );
    }),
  );

  it.effect("tells its packages, where it counts gigabytes of traffic and the domains beside the first", () =>
    Effect.gen(function* () {
      const none = 999_999_999;
      const { driver } = yield* playing({
        "/nodeworx/packages listDetails": done([
          {
            id: "2",
            name: "Fifteens",
            OPT_STORAGE: 15.5,
            OPT_BANDWIDTH: 15,
            OPT_SLAVE_DOMAINS: 0,
            OPT_EMAIL_BOXES: 15,
            OPT_MYSQL_DBS: 0,
          },
          {
            id: "1",
            name: "Unlimited",
            OPT_STORAGE: none,
            OPT_BANDWIDTH: none,
            OPT_SLAVE_DOMAINS: none,
            OPT_EMAIL_BOXES: none,
          },
        ]),
      });
      const packages = yield* driver.packages?.(server) ?? Effect.die("There are no packages.");
      assert.deepStrictEqual(packages, [
        { name: "Fifteens", limits: { disk: 16, traffic: 15360, websites: 1, mailboxes: 15, databases: 0 } },
        {
          name: "Unlimited",
          limits: { disk: null, traffic: null, websites: null, mailboxes: null, databases: undefined },
        },
      ]);
    }),
  );
});
