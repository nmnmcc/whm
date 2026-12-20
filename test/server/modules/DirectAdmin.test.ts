import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, type Schema } from "effect";

import { CalendarDate } from "#domain/CalendarDate";
import { Email, HostName } from "#domain/Text";
import type { Account, Listed } from "#server/modules/Panel";
import { directadmin } from "#server/modules/panels/DirectAdmin";

import type { Reply } from "../../support/http.ts";
import { account, failureOf, play, server } from "../../support/panels.ts";

const done: Reply = { body: "error=0&text=Done&details=\n" };
const denied: Reply = { body: "error=1&text=Unable%20to%20do%20this&details=That%20is%20not%20possible" };
const refused = { reason: "Refused", detail: "Unable to do this: That is not possible" };

const open = (answers: Readonly<Record<string, Reply>>, settings: Schema.Json = { package: "basic", ip: "" }) =>
  Effect.gen(function* () {
    const { calls, driver } = yield* play(directadmin, answers);
    return { calls, panel: yield* driver.open(server, settings) };
  });

/** An account that tells little more than its name. */
const listedAs = (username: string, values: Partial<Listed>): Listed => ({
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

describe("DirectAdmin", () => {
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
      const other = yield* open(answers, { package: "basic", ip: "192.0.2.99" });
      yield* other.panel.create(account);
      assert.deepInclude((yield* other.calls)[0]?.[1], { ip: "192.0.2.99" });
    }),
  );

  it.effect("creates nothing without a domain or an address", () =>
    Effect.gen(function* () {
      const { calls, driver } = yield* play(directadmin, { CMD_API_ACCOUNT_USER: done });
      const settings = { package: "basic", ip: "" };
      const homeless = yield* driver.open(server, settings);
      assert.strictEqual((yield* failureOf(homeless.create({ ...account, domain: null }))).reason, "Refused");
      const nowhere = yield* driver.open({ ...server, ip: "" }, settings);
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
      assert.deepStrictEqual(yield* create({ body: "domain=example.com&email=jo%40example.org&suspended=no" }), {
        username: "joshop",
        data: {},
      });
      const someone = { body: "domain=example.com&email=someone%40example.net" };
      assert.deepStrictEqual(yield* failureOf(create(someone)), refused);
      assert.deepStrictEqual(yield* failureOf(create({ body: "error=1&text=No%20such%20user" })), refused);
    }),
  );

  it.effect("suspends an account and lifts the suspension", () =>
    Effect.gen(function* () {
      const { calls, panel } = yield* open({ CMD_API_SELECT_USERS: done });
      yield* panel.suspend(account, "Overdue");
      yield* panel.unsuspend(account);
      assert.deepStrictEqual(yield* calls, [
        ["CMD_API_SELECT_USERS", { location: "CMD_SELECT_USERS", suspend: "Suspend", select0: "joshop" }],
        ["CMD_API_SELECT_USERS", { location: "CMD_SELECT_USERS", suspend: "Unsuspend", select0: "joshop" }],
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
      const chosen: Account = { ...account, options: { package: "pro" } };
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
      yield* panel.setPassword(account);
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
      };
      const { calls, driver } = yield* play(directadmin, {
        CMD_API_SHOW_ALL_USERS: { body: "list[]=joshop&list[]=agency&list[]=bo&list[]=admin" },
        CMD_API_SHOW_RESELLERS: { body: "list[]=agency" },
        CMD_API_SHOW_USER_CONFIG: ({ url }) => ({ body: configs[url.searchParams.get("user") ?? ""] ?? "" }),
      });
      const listed = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.deepStrictEqual((yield* calls).slice(0, 2), [
        ["CMD_API_SHOW_ALL_USERS", {}],
        ["CMD_API_SHOW_RESELLERS", {}],
      ]);
      assert.deepStrictEqual(listed, [
        listedAs("joshop", {
          domain: HostName.make("example.com"),
          email: Email.make("jo@example.org"),
          ip: "192.0.2.10",
          plan: "basic",
          since: CalendarDate.make("2023-10-12"),
        }),
        // Its limits are its own, so it has no package.
        listedAs("agency", { domain: HostName.make("agency.example"), ip: "192.0.2.11", plan: "", suspended: true }),
        listedAs("bo", { domain: HostName.make("bo.example"), plan: "small", reseller: "agency" }),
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
      assert.deepStrictEqual(listed, [listedAs("joshop", { domain: HostName.make("example.com"), plan: "basic" })]);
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
