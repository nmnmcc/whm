import { assert, layer } from "@effect/vitest";
import { Domain, type Panel } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Option, Schema } from "effect";

import { directadmin } from "../src/DirectAdmin.ts";

const { account, givePassword, play, server } = Panels;

const done: Reply = { body: "error=0&text=Done&details=\n" };
const denied: Reply = { body: "error=1&text=Unable%20to%20do%20this&details=That%20is%20not%20possible" };
const refused = { reason: "Refused", detail: "Unable to do this: That is not possible" };

const users = { package: "basic", ip: "", reseller: false };
const resellers = { package: "agency", ip: "", reseller: true };

const open = (answers: Readonly<Record<string, Reply>>, settings: Schema.Json = users) =>
  Effect.gen(function* () {
    const { calls, driver } = yield* play(directadmin, answers);
    return { calls, panel: yield* driver.open(server, settings) };
  });

/** An account that tells little more than its name. */
const listedAs = (username: string, values: Partial<Panel.Listed>): Panel.Listed => ({
  id: username,
  username,
  domain: null,
  name: "",
  company: "",
  email: null,
  plan: "",
  ip: "",
  suspended: false,
  since: null,
  reseller: null,
  data: {},
  ...values,
});

layer(database())("DirectAdmin", (it) => {
  it.effect("signs in with a name and a password", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* play(directadmin, {
        CMD_API_SHOW_USERS: { body: "list[]=joshop&list[]=bo" },
      });
      yield* driver.test(server);
      yield* driver.test({ ...server, port: 443, verified: false });
      const [usual, other] = yield* received;
      assert.strictEqual(usual?.method, "GET");
      assert.strictEqual(usual?.url.href, "https://panel.example.net:2222/CMD_API_SHOW_USERS");
      assert.strictEqual(usual?.headers["authorization"], "Basic cmVzZWxsZXI6VE9LRU4xMjM=");
      assert.isTrue(usual?.isVerified);
      assert.strictEqual(other?.url.host, "panel.example.net");
      assert.isFalse(other?.isVerified);
    }),
  );

  it.effect("is let in by a panel that has no accounts yet", () =>
    Effect.gen(function* () {
      const { driver } = yield* play(directadmin, { CMD_API_SHOW_USERS: { body: "" } });
      yield* driver.test(server);
    }),
  );

  it.effect("knows when it is not let in", () =>
    Effect.gen(function* () {
      const test = Effect.fnUntraced(function* (answer: Reply) {
        const { driver } = yield* play(directadmin, { CMD_API_SHOW_USERS: answer });
        return yield* failureOf(driver.test(server));
      });
      const outside = { reason: "Refused", detail: "DirectAdmin does not let this user in, or not do this." };
      assert.deepStrictEqual(yield* test({ body: "\n<html><form action=CMD_LOGIN>" }), outside);
      assert.deepStrictEqual(yield* test({ body: "", headers: { "X-DirectAdmin": "Unauthorized" } }), outside);
      assert.deepStrictEqual(yield* test({ status: 401, body: "" }), outside);
      assert.deepStrictEqual(yield* test({ status: 500, body: "<html>Oh no</html>" }), {
        reason: "Unreachable",
        detail: "DirectAdmin answered with status 500.",
      });
    }),
  );

  it.effect("signs staff in with a login URL of its user, bound to no address", () =>
    Effect.gen(function* () {
      const url =
        "https://panel.example.net:2222/api/login/url?key=JZX7CCWZD7QRJILTDOQCJLGFCL5BGEMLPYQSILM63XSFY4S2UBEJNG65KQX2MAILF";
      // As DirectAdmin describes its answer.
      const made =
        `{"allowNetworks":[],"created":"2026-12-21T09:00:00Z","createdBy":"reseller,192.0.2.1",` +
        `"expires":"2026-12-24T09:00:00Z","id":"HASHURLX4P7VZEOGQE75ZMJDWVNARAAZY","url":"${url}"}`;
      const { driver, received } = yield* play(directadmin, {
        urls: { headers: { "Content-Type": "application/json" }, body: made },
      });
      const link = yield* driver.signIn?.(server, "198.51.100.7") ?? Effect.die("There is no sign-in.");
      assert.strictEqual(link.href, url);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url.href, "https://panel.example.net:2222/api/login-keys/urls");
      assert.strictEqual(request?.headers["authorization"], "Basic cmVzZWxsZXI6VE9LRU4xMjM=");
      assert.strictEqual(request?.body, '{"allowNetworks":[],"currentPassword":"TOKEN123"}');

      const failure = Effect.fnUntraced(function* (answer: Reply) {
        const refusing = yield* play(directadmin, { urls: answer });
        return yield* failureOf(refusing.driver.signIn?.(server, "") ?? Effect.die("There is no sign-in."));
      });
      assert.deepStrictEqual(yield* failure({ status: 404, body: "<html>Not found</html>" }), {
        reason: "Unsupported",
        detail: "This version of DirectAdmin makes no login URLs.",
      });
      assert.deepStrictEqual(yield* failure({ status: 402, body: '{"type":"LICENSE_OVERUSED"}' }), {
        reason: "Refused",
        detail: "LICENSE_OVERUSED",
      });
      assert.deepStrictEqual(
        yield* failure({ status: 400, body: '{"message":"login keys are disabled","type":"BAD_REQUEST"}' }),
        { reason: "Refused", detail: "login keys are disabled" },
      );
      assert.deepStrictEqual(yield* failure({ status: 500, body: '{"message":"oops","type":"INTERNAL_ERROR"}' }), {
        reason: "Unreachable",
        detail: "oops",
      });
    }),
  );

  it.effect("creates an account at the address of the server, or that of the product", () =>
    Effect.gen(function* () {
      const answers = { CMD_API_ACCOUNT_USER: done };
      const { calls, panel } = yield* open(answers);
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: {} });
      assert.deepStrictEqual(yield* calls, [
        [
          "CMD_API_ACCOUNT_USER",
          {
            action: "create",
            add: "Submit",
            username: "joshop",
            email: "jo@example.org",
            passwd: "s3cret&=x",
            passwd2: "s3cret&=x",
            domain: "example.com",
            package: "basic",
            ip: "192.0.2.10",
            notify: "no",
          },
        ],
      ]);
      const other = yield* open(answers, { ...users, ip: "192.0.2.99" });
      yield* other.panel.create(account);
      assert.deepInclude((yield* other.calls)[0]?.[1], { ip: "192.0.2.99" });
    }),
  );

  it.effect("creates nothing without a domain or an address", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(directadmin, { CMD_API_ACCOUNT_USER: done });
      const homeless = yield* driver.open(server, users);
      assert.strictEqual((yield* failureOf(homeless.create({ ...account, domain: null }))).reason, "Refused");
      const nowhere = yield* driver.open({ ...server, ip: "" }, users);
      assert.strictEqual((yield* failureOf(nowhere.create(account))).reason, "Refused");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("finds the account that it has created already, and not someone else's", () =>
    Effect.gen(function* () {
      const create = Effect.fnUntraced(function* (config: Reply) {
        const { calls, panel } = yield* open({ CMD_API_ACCOUNT_USER: denied, CMD_API_SHOW_USER_CONFIG: config });
        const created = yield* panel.create(account);
        assert.deepStrictEqual((yield* calls)[1], ["CMD_API_SHOW_USER_CONFIG", { user: "joshop" }]);
        return created;
      });
      const own = "domain=example.com&email=jo%40example.org&suspended=no&usertype=user";
      assert.deepStrictEqual(yield* create({ body: own }), { username: "joshop", data: {} });
      const someone = { body: "domain=example.com&email=someone%40example.net&usertype=user" };
      assert.deepStrictEqual(yield* failureOf(create(someone)), refused);
      const reseller = { body: "domain=example.com&email=jo%40example.org&usertype=reseller" };
      assert.deepStrictEqual(yield* failureOf(create(reseller)), refused);
      assert.deepStrictEqual(yield* failureOf(create({ body: "error=1&text=No%20such%20user" })), refused);
    }),
  );

  it.effect("knows what an earlier attempt has left, and leaves the account of someone else alone", () =>
    Effect.gen(function* () {
      const earlier = Effect.fnUntraced(function* (names: string, email: string) {
        const { panel } = yield* open({
          CMD_API_SHOW_USERS: { body: names },
          CMD_API_SHOW_USER_CONFIG: { body: `domain=example.com&email=${email}&usertype=user` },
        });
        return yield* panel.earlier(account);
      });
      const own = Option.some({ username: "joshop", data: {} });
      assert.deepStrictEqual(yield* earlier("list[]=bo&list[]=joshop", "jo%40example.org"), own);
      assert.deepStrictEqual(yield* earlier("list[]=joshop", "someone%40example.net"), Option.none());
      assert.deepStrictEqual(yield* earlier("list[]=bo", "jo%40example.org"), Option.none());
    }),
  );

  it.effect("suspends an account and lifts the suspension, each as often as it is asked", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_SELECT_USERS: done });
      yield* panel.suspend(account, "Overdue");
      yield* panel.suspend(account, "Overdue");
      yield* panel.unsuspend(account);
      const suspend = { location: "CMD_SELECT_USERS", dosuspend: "yes", select0: "joshop" };
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_SELECT_USERS", suspend],
        ["CMD_API_SELECT_USERS", suspend],
        ["CMD_API_SELECT_USERS", { location: "CMD_SELECT_USERS", dounsuspend: "yes", select0: "joshop" }],
      ]);
    }),
  );

  it.effect("believes that something is done only if it is told so", () =>
    Effect.gen(function* () {
      const no = yield* open({ CMD_API_SELECT_USERS: denied });
      assert.deepStrictEqual(yield* failureOf(no.panel.unsuspend(account)), refused);
      const brief = yield* open({ CMD_API_SELECT_USERS: { body: "error=1&text=No%20such%20user" } });
      assert.strictEqual((yield* failureOf(brief.panel.unsuspend(account))).detail, "No such user");
      const silent = yield* open({ CMD_API_SELECT_USERS: { body: "" } });
      assert.strictEqual((yield* failureOf(silent.panel.unsuspend(account))).reason, "Unreachable");
    }),
  );

  it.effect("deletes an account, and does not mind if it is gone", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_SELECT_USERS: done });
      yield* panel.terminate(account);
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_SELECT_USERS", { confirmed: "Confirm", delete: "yes", select0: "joshop" }],
      ]);
      const others = yield* open({ CMD_API_SELECT_USERS: denied, CMD_API_SHOW_USERS: { body: "list[]=bo" } });
      yield* others.panel.terminate(account);
      const nobody = yield* open({ CMD_API_SELECT_USERS: denied, CMD_API_SHOW_USERS: { body: "" } });
      yield* nobody.panel.terminate(account);
    }),
  );

  it.effect("does not take an account for deleted that is there or that it may not see", () =>
    Effect.gen(function* () {
      const list = { body: "list[]=bo&list[]=joshop" };
      const kept = yield* open({ CMD_API_SELECT_USERS: denied, CMD_API_SHOW_USERS: list });
      assert.deepStrictEqual(yield* failureOf(kept.panel.terminate(account)), refused);
      const page = { body: "<html>" };
      const outside = yield* open({ CMD_API_SELECT_USERS: page, CMD_API_SHOW_USERS: page });
      assert.strictEqual((yield* failureOf(outside.panel.terminate(account))).reason, "Refused");
    }),
  );

  it.effect("gives an account the package of the product, or the one that was chosen", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_MODIFY_USER: done });
      const chosen: Panel.Account = { ...account, options: { package: "pro" } };
      yield* panel.change(chosen);
      yield* panel.change(account);
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_MODIFY_USER", { action: "package", user: "joshop", package: "pro" }],
        ["CMD_API_MODIFY_USER", { action: "package", user: "joshop", package: "basic" }],
      ]);
    }),
  );

  it.effect("customizes the limits that options set, and keeps the others as the user has them", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({
        CMD_API_MODIFY_USER: done,
        CMD_API_SHOW_USER_CONFIG: {
          body: "quota=1000&bandwidth=unlimited&vdomains=1&nemails=10&mysql=2&ssh=OFF&cgi=ON&domain=example.com",
        },
      });
      yield* panel.change({
        ...account,
        options: { package: "pro", traffic: "50", nemails: "x", mailboxes: "unlimited", ssh: "1", shell: "on" },
      });
      const [packaged, read, customized] = yield* calls;
      assert.deepStrictEqual(packaged, ["CMD_API_MODIFY_USER", { action: "package", user: "joshop", package: "pro" }]);
      assert.deepStrictEqual(read, ["CMD_API_SHOW_USER_CONFIG", { user: "joshop" }]);
      assert.deepStrictEqual(customized, [
        "CMD_API_MODIFY_USER",
        {
          action: "customize",
          user: "joshop",
          quota: "1000",
          uquota: "OFF",
          bandwidth: "51200",
          ubandwidth: "OFF",
          vdomains: "1",
          uvdomains: "OFF",
          unemails: "ON",
          mysql: "2",
          umysql: "OFF",
          cgi: "ON",
          ssh: "ON",
        },
      ]);
    }),
  );

  it.effect("changes only the package if no option sets a limit", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_MODIFY_USER: done });
      yield* panel.change({ ...account, options: { package: "pro", ip: "1.2.3.4" } });
      assert.strictEqual((yield* calls).length, 1);
    }),
  );

  it.effect("sets a password", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_USER_PASSWD: done });
      yield* givePassword(panel, account);
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_USER_PASSWD", { username: "joshop", passwd: "s3cret&=x", passwd2: "s3cret&=x" }],
      ]);
    }),
  );

  it.effect("lists all accounts but those of administrators, and tells those of resellers", () =>
    Effect.gen(function* () {
      const configs: Readonly<Record<string, string>> = {
        joshop:
          "usertype=user&domain=example.com&email=jo%40example.org&ip=192.0.2.10&package=basic&suspended=no&date_created=Thu%20Oct%2012%2015%3A18%3A50%202023&creator=reseller",
        agency:
          "usertype=reseller&domain=agency.example&email=&ip=192.0.2.11&package=custom&suspended=yes&creator=admin",
        bo: "usertype=user&domain=bo.example&package=small&suspended=no&creator=agency",
        admin: "usertype=admin&domain=&creator=root",
        studio: "usertype=reseller&domain=studio.example&package=gold&suspended=no&creator=admin",
      };
      const { calls, driver } = yield* play(directadmin, {
        CMD_API_SHOW_ALL_USERS: { body: "list[]=joshop&list[]=agency&list[]=bo&list[]=admin" },
        CMD_API_SHOW_RESELLERS: { body: "list[]=agency&list[]=studio" },
        CMD_API_SHOW_USER_CONFIG: ({ url }) => ({ body: configs[url.searchParams.get("user") ?? ""] ?? "" }),
      });
      const listed = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.deepStrictEqual((yield* calls).slice(0, 2), [
        ["CMD_API_SHOW_ALL_USERS", {}],
        ["CMD_API_SHOW_RESELLERS", {}],
      ]);
      assert.deepStrictEqual(listed, [
        listedAs("joshop", {
          domain: Domain.HostName.make("example.com"),
          email: Domain.Email.make("jo@example.org"),
          ip: "192.0.2.10",
          plan: "basic",
          since: Domain.CalendarDate.make("2023-10-12"),
        }),
        listedAs("agency", { domain: Domain.HostName.make("agency.example"), ip: "192.0.2.11", suspended: true }),
        listedAs("bo", { domain: Domain.HostName.make("bo.example"), plan: "small", reseller: "agency" }),
        // Resellers have packages of their own, which are none for users.
        listedAs("studio", { domain: Domain.HostName.make("studio.example") }),
      ]);
    }),
  );

  it.effect("lists only its own accounts for a reseller", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(directadmin, {
        CMD_API_SHOW_ALL_USERS: { status: 403, body: "" },
        CMD_API_SHOW_RESELLERS: { status: 403, body: "" },
        CMD_API_SHOW_USERS: { body: "list[]=joshop" },
        CMD_API_SHOW_USER_CONFIG: { body: "usertype=user&domain=example.com&package=basic&creator=reseller" },
      });
      const listed = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.deepStrictEqual(
        Array.map(yield* calls, ([command]) => command),
        ["CMD_API_SHOW_ALL_USERS", "CMD_API_SHOW_USERS", "CMD_API_SHOW_RESELLERS", "CMD_API_SHOW_USER_CONFIG"],
      );
      assert.deepStrictEqual(listed, [
        listedAs("joshop", { domain: Domain.HostName.make("example.com"), plan: "basic" }),
      ]);
    }),
  );

  it.effect("reads how much is used, and of how much", () =>
    Effect.gen(function* () {
      const usage = Effect.fnUntraced(function* (used: string, limits: string) {
        const { calls, panel } = yield* open({
          CMD_API_SHOW_USER_USAGE: { body: used },
          CMD_API_SHOW_USER_CONFIG: { body: limits },
        });
        const answer = yield* panel.usage?.(account) ?? Effect.die("There is no usage.");
        assert.deepStrictEqual(yield* calls, [
          ["CMD_API_SHOW_USER_USAGE", { user: "joshop" }],
          ["CMD_API_SHOW_USER_CONFIG", { user: "joshop" }],
        ]);
        return answer;
      });
      const limits = "bandwidth=unlimited&quota=2048&package=basic";
      assert.deepStrictEqual(yield* usage("bandwidth=1234.56&quota=99.4&domainptr=0", limits), {
        diskMegabytes: 99,
        diskLimit: 2048,
        trafficMegabytes: 1235,
        trafficLimit: null,
      });
      assert.strictEqual((yield* failureOf(usage("bandwidth=1&quota=lots", limits))).reason, "Unreachable");
      assert.strictEqual((yield* failureOf(usage("bandwidth=1&quota=", limits))).reason, "Unreachable");
      assert.strictEqual((yield* failureOf(usage("bandwidth=1", limits))).reason, "Unreachable");
    }),
  );
});

/** What the newer interface of DirectAdmin tells of what a reseller uses, as its description has it. */
const usageOf = (quota: string, bandwidth: string) =>
  `{"quotaBytes":{${quota}},"bandwidthBytes":{${bandwidth}},"users":{"allocation":0,"limit":10,"usage":3}}`;

layer(database())("A reseller at DirectAdmin", (it) => {
  it("has no address of the product", () => {
    const isRight = Schema.is(directadmin.settings);
    const product = { package: "agency", ip: "192.0.2.20" };
    assert.isTrue(isRight({ ...product, reseller: false }));
    assert.isTrue(isRight({ ...product, ip: "", reseller: true }));
    assert.isFalse(isRight({ ...product, reseller: true }));
  });

  const created: Reply = { body: "error=0&text=Reseller%20Created&details=" };

  it.effect("is made with the package of the product, or the one that was chosen, at the main address", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_ACCOUNT_RESELLER: created }, resellers);
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: {} });
      yield* panel.create({ ...account, options: { package: "agency-pro" } });
      const parameters = {
        action: "create",
        add: "Submit",
        username: "joshop",
        email: "jo@example.org",
        passwd: "s3cret&=x",
        passwd2: "s3cret&=x",
        domain: "example.com",
        package: "agency",
        ip: "shared",
        notify: "no",
      };
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_ACCOUNT_RESELLER", parameters],
        ["CMD_API_ACCOUNT_RESELLER", { ...parameters, package: "agency-pro" }],
      ]);
      const elsewhere = yield* play(directadmin, { CMD_API_ACCOUNT_RESELLER: created });
      const homeless = yield* elsewhere.driver.open({ ...server, ip: "" }, resellers);
      yield* homeless.create(account);
      assert.deepInclude((yield* elsewhere.calls)[0]?.[1], { ip: "shared" });
    }),
  );

  it.effect("is found if it was made already, but not a user of the same name", () =>
    Effect.gen(function* () {
      const create = Effect.fnUntraced(function* (config: string) {
        const { calls, panel } = yield* open(
          { CMD_API_ACCOUNT_RESELLER: denied, CMD_API_SHOW_USER_CONFIG: { body: config } },
          resellers,
        );
        const made = yield* panel.create(account);
        assert.deepStrictEqual((yield* calls)[1], ["CMD_API_SHOW_USER_CONFIG", { user: "joshop" }]);
        return made;
      });
      const own = "domain=example.com&email=jo%40example.org&usertype=reseller";
      assert.deepStrictEqual(yield* create(own), { username: "joshop", data: {} });
      const user = "domain=example.com&email=jo%40example.org&usertype=user";
      assert.deepStrictEqual(yield* failureOf(create(user)), refused);
    }),
  );

  it.effect("needs a domain, and no address of the product", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(directadmin, { CMD_API_ACCOUNT_RESELLER: created });
      const panel = yield* driver.open(server, resellers);
      assert.strictEqual((yield* failureOf(panel.create({ ...account, domain: null }))).reason, "Refused");
      assert.strictEqual((yield* failureOf(driver.open(server, { ...resellers, ip: "192.0.2.99" }))).reason, "Refused");
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("gets disk space and traffic from options, each on its own", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open(
        { CMD_API_ACCOUNT_RESELLER: created, CMD_API_MODIFY_RESELLER: done },
        resellers,
      );
      yield* panel.create({ ...account, options: { disk: "20", traffic: "unlimited" } });
      assert.deepStrictEqual(Array.drop(yield* calls, 1), [
        ["CMD_API_MODIFY_RESELLER", { action: "single", user: "joshop", quota: "20480" }],
        ["CMD_API_MODIFY_RESELLER", { action: "single", user: "joshop", ubandwidth: "unlimited" }],
      ]);
    }),
  );

  it.effect("gets no other limit from options, and is not made if one is asked for", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_ACCOUNT_RESELLER: created }, resellers);
      assert.deepStrictEqual(
        yield* failureOf(panel.create({ ...account, options: { disk: "20", mailboxes: "50", shell: "1" } })),
        {
          reason: "Unsupported",
          detail: "DirectAdmin takes only the disk space and the traffic of a reseller, not mailboxes, shell.",
        },
      );
      assert.deepStrictEqual(yield* failureOf(panel.change({ ...account, options: { cgi: "0" } })), {
        reason: "Unsupported",
        detail: "DirectAdmin takes only the disk space and the traffic of a reseller, not cgi.",
      });
      assert.deepStrictEqual(yield* calls, []);
    }),
  );

  it.effect("is suspended and its suspension lifted as a user is", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_SELECT_USERS: done }, resellers);
      yield* panel.suspend(account, "Overdue");
      yield* panel.unsuspend(account);
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_SELECT_USERS", { location: "CMD_SELECT_USERS", dosuspend: "yes", select0: "joshop" }],
        ["CMD_API_SELECT_USERS", { location: "CMD_SELECT_USERS", dounsuspend: "yes", select0: "joshop" }],
      ]);
    }),
  );

  it.effect("is deleted, also if it is gone, but not if it is still among the resellers", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_SELECT_USERS: done }, resellers);
      yield* panel.terminate(account);
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_SELECT_USERS", { confirmed: "Confirm", delete: "yes", select0: "joshop" }],
      ]);
      const gone = yield* open(
        { CMD_API_SELECT_USERS: denied, CMD_API_SHOW_RESELLERS: { body: "list[]=studio" } },
        resellers,
      );
      yield* gone.panel.terminate(account);
      assert.deepStrictEqual(
        Array.map(yield* gone.calls, ([command]) => command),
        ["CMD_API_SELECT_USERS", "CMD_API_SHOW_RESELLERS"],
      );
      const kept = yield* open(
        { CMD_API_SELECT_USERS: denied, CMD_API_SHOW_RESELLERS: { body: "list[]=studio&list[]=joshop" } },
        resellers,
      );
      assert.deepStrictEqual(yield* failureOf(kept.panel.terminate(account)), refused);
    }),
  );

  it.effect("gets another reseller package, and then the limits of its options", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_MODIFY_RESELLER: done }, resellers);
      yield* panel.change(account);
      yield* panel.change({ ...account, options: { package: "agency-pro", disk: "unlimited" } });
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_MODIFY_RESELLER", { action: "package", user: "joshop", package: "agency" }],
        ["CMD_API_MODIFY_RESELLER", { action: "package", user: "joshop", package: "agency-pro" }],
        ["CMD_API_MODIFY_RESELLER", { action: "single", user: "joshop", uquota: "unlimited" }],
      ]);
    }),
  );

  it.effect("gets a password as a user does", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_USER_PASSWD: done }, resellers);
      yield* givePassword(panel, account);
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_USER_PASSWD", { username: "joshop", passwd: "s3cret&=x", passwd2: "s3cret&=x" }],
      ]);
    }),
  );

  it.effect("tells what it and its users use together, of how much", () =>
    Effect.gen(function* () {
      const usage = Effect.fnUntraced(function* (reply: Reply) {
        const { driver, received } = yield* play(directadmin, { usage: reply });
        const panel = yield* driver.open(server, resellers);
        const answer = yield* panel.usage?.(account) ?? Effect.die("There is no usage.");
        const [request] = yield* received;
        assert.strictEqual(request?.method, "GET");
        assert.strictEqual(request?.url.href, "https://panel.example.net:2222/api/resellers/joshop/usage");
        assert.strictEqual(request?.headers["authorization"], "Basic cmVzZWxsZXI6VE9LRU4xMjM=");
        return answer;
      });
      assert.deepStrictEqual(
        yield* usage({
          body: usageOf(
            '"allocation":9993456,"limit":-1,"unlimited":true,"usage":265265',
            '"allocation":0,"limit":10737418240,"unlimited":false,"usage":1572864000',
          ),
        }),
        { diskMegabytes: 0, diskLimit: null, trafficMegabytes: 1500, trafficLimit: 10240 },
      );
      assert.deepStrictEqual(
        yield* usage({
          body: usageOf('"allocation":0,"limit":-1,"usage":5242880', '"allocation":0,"limit":1048576,"usage":0'),
        }),
        { diskMegabytes: 5, diskLimit: null, trafficMegabytes: 0, trafficLimit: 1 },
      );
      assert.deepStrictEqual(yield* failureOf(usage({ status: 404, body: '{"type":"NOT_FOUND"}' })), {
        reason: "Refused",
        detail: "DirectAdmin does not know this account.",
      });
      assert.strictEqual(
        (yield* failureOf(usage({ status: 403, body: '{"type":"ACCESS_DENIED"}' }))).reason,
        "Refused",
      );
      assert.strictEqual((yield* failureOf(usage({ status: 500, body: "{}" }))).reason, "Unreachable");
      assert.strictEqual((yield* failureOf(usage({ body: usageOf("", "") }))).reason, "Unreachable");
    }),
  );

  it.effect("tells its packages, each of which it is asked about", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(directadmin, {
        CMD_API_PACKAGES_USER: ({ url }) => ({
          body:
            url.searchParams.get("package") === null
              ? "list[]=basic&list[]=gold"
              : url.searchParams.get("package") === "basic"
                ? "bandwidth=10240&quota=1024.5&vdomains=1&nemails=5&mysql=0&aftp=OFF"
                : "bandwidth=unlimited&quota=unlimited&vdomains=unlimited&nemails=unlimited",
        }),
      });
      const packages = yield* driver.packages?.(server) ?? Effect.die("There are no packages.");
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_PACKAGES_USER", {}],
        ["CMD_API_PACKAGES_USER", { package: "basic" }],
        ["CMD_API_PACKAGES_USER", { package: "gold" }],
      ]);
      assert.deepStrictEqual(packages, [
        { name: "basic", limits: { disk: 1025, traffic: 10240, websites: 1, mailboxes: 5, databases: 0 } },
        {
          name: "gold",
          limits: { disk: null, traffic: null, websites: null, mailboxes: null, databases: undefined },
        },
      ]);
    }),
  );
});
