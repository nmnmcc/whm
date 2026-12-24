import { assert, layer } from "@effect/vitest";
import { Domain } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Received, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Option, Predicate, Record, Redacted, Schema, String, Struct } from "effect";

import { virtualmin } from "../src/Virtualmin.ts";

const { account, givePassword, play, server } = Panels;

// oxlint-disable-next-line effecttsgo/schema-sync -- It is plain JSON that cannot fail.
const written = Schema.encodeSync(Schema.fromJsonString(Schema.Unknown));

/** What `remote.cgi` answers with `json=1`. */
const json = (body: object): Reply => ({ headers: { "Content-Type": "application/json" }, body: `${written(body)}\n` });

const succeeded = (command: string, output = ""): Reply => json({ command, status: "success", output });

/** A program that failed: the first line of what it wrote is the error. */
const failed = (command: string, ...lines: ReadonlyArray<string>): Reply =>
  json({ command, status: "failure", error: lines[0], full_error: `${Array.join(lines, "\n")}\n` });

/** A virtual server as `list-domains` writes it with `multiline`, with fewer of its values. */
const shown = (domain: string, values: Readonly<Record<string, string | null>> = {}) => ({
  name: domain,
  values: Record.map(
    Record.filter(
      {
        ID: "175318297412345",
        Type: "Top-level server",
        Description: "Jo",
        "Plan ID": "0",
        Plan: "Default Plan",
        Username: "joshop",
        "Home directory": "/home/joshop",
        "Contact email": "jo@example.org",
        "Created on": "02/04/2025 10:15",
        "Created Unix time": "1743588902",
        "IP address": "192.0.2.10 (Shared)",
        Features: "unix dir mail dns web webmin",
        "Server quota": "1 GB",
        "Server block quota": "1048576",
        "Server quota used": "120 MB",
        "Server block quota used": "122880",
        "Server byte quota used": "125829120",
        "Bandwidth limit": "10 GB",
        "Bandwidth byte limit": "10737418240",
        "Bandwidth usage": "348 MB",
        "Bandwidth byte usage": "364904448",
        ...values,
      },
      Predicate.isNotNull,
    ),
    (value) => [value],
  ),
});

/** The keys of values, as the conversion to JSON writes them. */
const converted = ({ name, values }: ReturnType<typeof shown>) => ({
  name,
  values: Record.fromEntries(
    Array.map(
      Record.toEntries(values),
      ([key, value]) => [String.replaceAll(" ", "_")(String.toLowerCase(key)), value] as const,
    ),
  ),
});

const listing = (...servers: ReadonlyArray<ReturnType<typeof shown>>): Reply =>
  json({ command: "list-domains", status: "success", data: Array.map(servers, converted) });

const parametersOf = ({ body }: Received): Readonly<Record<string, string>> =>
  Record.fromEntries(new URLSearchParams(body));

type Answer = Reply | ((parameters: Readonly<Record<string, string>>) => Reply);

/** A Virtualmin that answers each program, and the programs that it was given with their other parameters. */
const playing = Effect.fnUntraced(function* (answers: Readonly<Record<string, Answer>>) {
  const { calls, driver, received } = yield* play(virtualmin, {
    "remote.cgi": (request) => {
      const parameters = parametersOf(request);
      const answer =
        answers[parameters["program"] ?? ""] ??
        json({ status: "error", error: `Remote program ${parameters["program"]} does not exist` });
      return Predicate.isFunction(answer) ? answer(parameters) : answer;
    },
  });
  return {
    driver,
    received,
    programs: Effect.map(
      calls,
      Array.map(([, parameters]) => [parameters["program"], Struct.omit(parameters, ["program", "json"])] as const),
    ),
  };
});

/** A Virtualmin that has the virtual server of the service, unless it is told to answer otherwise. */
const open = (answers: Readonly<Record<string, Answer>>, settings: Schema.Json = { plan: "Default Plan" }) =>
  Effect.gen(function* () {
    const { driver, programs } = yield* playing({ "list-domains": listing(shown("example.com")), ...answers });
    return { programs, panel: yield* driver.open(server, settings) };
  });

/** How it is looked up, by itself and among all. */
const lookedUp = ["list-domains", { domain: "example.com", multiline: "" }] as const;
const listed = ["list-domains", { toplevel: "", multiline: "" }] as const;

const info = succeeded("info", "host:\n   hostname: panel.example.net\n   virtualmin version: 7.30.8.gpl\n");

/** A plan as `list-plans` writes it, under its ID. */
const plan = (id: string, values: Readonly<Record<string, string>>) => ({
  name: id,
  values: Record.map(values, (value) => [value]),
});

layer(database())("Virtualmin", (it) => {
  it.effect("runs programs as the master administrator, and asks for JSON", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* playing({ info });
      yield* driver.test(server);
      yield* driver.test({ ...server, port: 443, verified: false });
      const [usual, other] = yield* received;
      assert.strictEqual(usual?.method, "POST");
      assert.strictEqual(usual?.url.href, "https://panel.example.net:10000/virtual-server/remote.cgi");
      assert.strictEqual(usual?.headers["authorization"], `Basic ${btoa("reseller:TOKEN123")}`);
      assert.deepStrictEqual(usual && parametersOf(usual), { program: "info", json: "1", search: "host" });
      assert.isTrue(usual?.isVerified);
      assert.strictEqual(other?.url.host, "panel.example.net");
      assert.isFalse(other?.isVerified);
    }),
  );

  it.effect("says why it is not let in or a program failed, and when it may work later", () =>
    Effect.gen(function* () {
      const test = Effect.fnUntraced(function* (answer: Reply) {
        const { driver } = yield* playing({ info: answer });
        return yield* failureOf(driver.test(server));
      });
      assert.deepStrictEqual(yield* test({ status: 401, body: "<h1>Error - Unauthorized</h1>" }), {
        reason: "Refused",
        detail: "Virtualmin does not let this user in. Only the master administrator may use its API.",
      });
      assert.deepStrictEqual(
        yield* test(json({ status: "error", error: "You are not allowed to run remote commands" })),
        {
          reason: "Refused",
          detail: "You are not allowed to run remote commands",
        },
      );
      assert.deepStrictEqual(yield* test(failed("info", "info.pl must be run as root")), {
        reason: "Refused",
        detail: "info.pl must be run as root",
      });
      assert.deepStrictEqual(yield* test(json({ command: "info", status: "failure", error: null })), {
        reason: "Refused",
        detail: "Virtualmin did not run info.",
      });
      assert.deepStrictEqual(yield* test({ status: 502, body: "" }), {
        reason: "Unreachable",
        detail: "Virtualmin answered with status 502.",
      });
      assert.deepStrictEqual(yield* test({ body: "<html>Login to Webmin</html>" }), {
        reason: "Unreachable",
        detail: "The answer makes no sense (status 200).",
      });
    }),
  );

  it.effect("makes a top-level server from the plan, with the limits that options set besides it", () =>
    Effect.gen(function* () {
      const answers = {
        "create-domain": succeeded("create-domain", "Creating virtual server example.com ..\nAll done!\n"),
        "modify-domain": succeeded("modify-domain"),
        "modify-limits": succeeded("modify-limits"),
      };
      const { panel, programs } = yield* open(answers);
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: {} });
      assert.deepStrictEqual(yield* programs, [
        [
          "create-domain",
          {
            domain: "example.com",
            user: "joshop",
            pass: "s3cret&=x",
            email: "jo@example.org",
            desc: "Jo",
            plan: "Default Plan",
            "features-from-plan": "",
            "limits-from-plan": "",
          },
        ],
      ]);

      const limited = yield* open(answers);
      yield* limited.panel.create({
        ...account,
        owner: { ...account.owner, name: "" },
        options: { plan: "Gold", disk: "2", traffic: "unlimited", mailboxes: "10", databases: "unlimited" },
      });
      assert.deepStrictEqual(yield* limited.programs, [
        [
          "create-domain",
          {
            domain: "example.com",
            user: "joshop",
            pass: "s3cret&=x",
            email: "jo@example.org",
            plan: "Gold",
            "features-from-plan": "",
            "limits-from-plan": "",
          },
        ],
        ["modify-domain", { domain: "example.com", quota: "2097152", uquota: "2097152", bw: "NONE" }],
        ["modify-limits", { domain: "example.com", "max-mailboxes": "10", "max-dbs": "UNLIMITED" }],
      ]);
    }),
  );

  it.effect("gives no value that Virtualmin would take for more arguments, and needs a domain", () =>
    Effect.gen(function* () {
      const { panel, programs } = yield* open({
        "create-domain": succeeded("create-domain"),
        "list-domains": failed("list-domains", "Virtual server example.com does not exist"),
      });
      assert.deepStrictEqual(yield* failureOf(panel.create({ ...account, password: Redacted.make("a\n--root") })), {
        reason: "Refused",
        detail: "Virtualmin takes each line of a value for an argument of its own.",
      });
      assert.deepStrictEqual(yield* failureOf(panel.create({ ...account, domain: null })), {
        reason: "Refused",
        detail: "Virtualmin makes every virtual server for a domain.",
      });
      yield* panel.create({ ...account, owner: { ...account.owner, name: "Jo: the\nShop" } });
      const made = Array.filter(yield* programs, ([program]) => program === "create-domain");
      assert.deepStrictEqual(
        Array.map(made, ([, { desc }]) => desc),
        ["Jo the Shop"],
      );
    }),
  );

  it.effect("finds the server that it made if the answer got lost, and not someone else's", () =>
    Effect.gen(function* () {
      const hosted = failed(
        "create-domain",
        "You are already hosting this domain",
        "",
        "Adds a new Virtualmin virtual server",
      );
      const again = yield* open({ "create-domain": hosted });
      yield* again.panel.create(account);
      const [creation, ...others] = yield* again.programs;
      assert.strictEqual(creation?.[0], "create-domain");
      assert.deepStrictEqual(others, [lookedUp]);
      assert.deepStrictEqual(yield* again.panel.earlier(account), Option.some({ username: "joshop", data: {} }));

      const someone = yield* open({
        "create-domain": hosted,
        "list-domains": listing(shown("example.com", { Username: "bo", "Contact email": "bo@example.org" })),
      });
      assert.deepStrictEqual(yield* failureOf(someone.panel.create(account)), {
        reason: "Refused",
        detail: "You are already hosting this domain",
      });
      assert.deepStrictEqual(yield* someone.panel.earlier(account), Option.none());
    }),
  );

  it.effect("disables a server with the reason, which may be disabled already", () =>
    Effect.gen(function* () {
      const { panel, programs } = yield* open({ "disable-domain": succeeded("disable-domain") });
      yield* panel.suspend(account, "Unpaid\ninvoice");
      assert.deepStrictEqual(yield* programs, [
        lookedUp,
        ["disable-domain", { domain: "example.com", why: "Unpaid invoice" }],
      ]);

      const already = yield* open({
        "disable-domain": failed("disable-domain", "Virtual server example.com is already disabled"),
        "list-domains": listing(shown("example.com", { Disabled: "Manually (Unpaid)" })),
      });
      yield* already.panel.suspend(account, "Unpaid");

      const gone = yield* open({
        "disable-domain": failed("disable-domain", "Virtual server example.com does not exist"),
        "list-domains": failed("list-domains", "Virtual server example.com does not exist"),
      });
      assert.deepStrictEqual(yield* failureOf(gone.panel.suspend(account, "Unpaid")), {
        reason: "Refused",
        detail: "Virtual server example.com does not exist",
      });
    }),
  );

  it.effect("enables a server, which may be enabled already", () =>
    Effect.gen(function* () {
      const { panel, programs } = yield* open({ "enable-domain": succeeded("enable-domain") });
      yield* panel.unsuspend(account);
      assert.deepStrictEqual(yield* programs, [lookedUp, ["enable-domain", { domain: "example.com" }]]);

      const already = yield* open({
        "enable-domain": failed("enable-domain", "Virtual server example.com is not disabled"),
      });
      yield* already.panel.unsuspend(account);
    }),
  );

  it.effect("deletes a server, which may be gone already", () =>
    Effect.gen(function* () {
      const { panel, programs } = yield* open({ "delete-domain": succeeded("delete-domain") });
      yield* panel.terminate(account);
      assert.deepStrictEqual(yield* programs, [listed, ["delete-domain", { domain: "example.com" }]]);

      const gone = yield* open({ "list-domains": listing(shown("example.net", { Username: "bo" })) });
      yield* gone.panel.terminate(account);
      assert.deepStrictEqual(yield* gone.programs, [listed]);

      const kept = yield* open({ "delete-domain": failed("delete-domain", "Failed to delete the Unix user") });
      assert.strictEqual((yield* failureOf(kept.panel.terminate(account))).reason, "Refused");
    }),
  );

  it.effect("leaves the server of someone else alone that has the same domain", () =>
    Effect.gen(function* () {
      const { panel, programs } = yield* open({ "list-domains": listing(shown("example.com", { Username: "bo" })) });
      yield* panel.terminate(account);
      const attempts = [
        panel.suspend(account, ""),
        panel.unsuspend(account),
        panel.change(account),
        givePassword(panel, account),
        panel.login?.(account, null) ?? Effect.void,
      ];
      yield* Effect.forEach(attempts, (attempt) =>
        Effect.map(failureOf(attempt), (failure) =>
          assert.deepStrictEqual(failure, {
            reason: "Refused",
            detail: "The virtual server example.com does not belong to the user joshop.",
          }),
        ),
      );
      assert.deepStrictEqual(yield* programs, [listed, ...Array.map(attempts, () => lookedUp)]);
    }),
  );

  it.effect("applies another plan with its limits, and keeps the features", () =>
    Effect.gen(function* () {
      const { panel, programs } = yield* open({
        "modify-domain": succeeded("modify-domain"),
        "modify-limits": succeeded("modify-limits"),
      });
      yield* panel.change(account);
      yield* panel.change({ ...account, options: { plan: "Gold", domains: "5", parkedDomains: "unlimited" } });
      assert.deepStrictEqual(yield* programs, [
        lookedUp,
        ["modify-domain", { domain: "example.com", "apply-plan": "Default Plan" }],
        lookedUp,
        ["modify-domain", { domain: "example.com", "apply-plan": "Gold" }],
        ["modify-limits", { domain: "example.com", "max-realdoms": "5", "max-aliasdoms": "UNLIMITED" }],
      ]);
    }),
  );

  it.effect("gives a server a new password", () =>
    Effect.gen(function* () {
      const { panel, programs } = yield* open({ "modify-domain": succeeded("modify-domain") });
      yield* givePassword(panel, account);
      assert.deepStrictEqual(yield* programs, [
        lookedUp,
        ["modify-domain", { domain: "example.com", pass: "s3cret&=x" }],
      ]);
    }),
  );

  it.effect("tells what a server uses, in megabytes, where it has quotas", () =>
    Effect.gen(function* () {
      const usage = (values: Readonly<Record<string, string | null>>) =>
        Effect.gen(function* () {
          const { panel } = yield* open({ "list-domains": listing(shown("example.com", values)) });
          return yield* panel.usage?.(account) ?? Effect.die("There is no usage.");
        });
      assert.deepStrictEqual(yield* usage({}), {
        diskMegabytes: 120,
        diskLimit: 1024,
        trafficMegabytes: 348,
        trafficLimit: 10240,
      });
      assert.deepStrictEqual(
        yield* usage({
          "Server block quota": "Unlimited",
          "Bandwidth byte limit": "Unlimited",
          "Bandwidth byte usage": null,
        }),
        { diskMegabytes: 120, diskLimit: null, trafficMegabytes: null, trafficLimit: null },
      );
      const { panel } = yield* open({
        "list-domains": listing(shown("example.com", { "Server block quota": null, "Server byte quota used": null })),
      });
      assert.strictEqual(
        (yield* failureOf(panel.usage?.(account) ?? Effect.die("There is no usage."))).reason,
        "Unsupported",
      );
    }),
  );

  it.effect("signs the owner in with a link of its own", () =>
    Effect.gen(function* () {
      const link = "https://panel.example.net:10000/session_login.cgi?session=7f3a9c";
      const { panel, programs } = yield* open({ "create-login-link": succeeded("create-login-link", `${link}\n`) });
      const url = yield* panel.login?.(account, null) ?? Effect.die("There is no login.");
      assert.strictEqual(url.href, link);
      assert.deepStrictEqual(yield* programs, [lookedUp, ["create-login-link", { domain: "example.com" }]]);

      const none = yield* open({
        "create-login-link": failed("create-login-link", "Virtual server example.com has no Webmin login"),
      });
      assert.strictEqual(
        (yield* failureOf(none.panel.login?.(account, null) ?? Effect.die("No login."))).reason,
        "Refused",
      );
    }),
  );

  it.effect("lists its top-level servers with their owners", () =>
    Effect.gen(function* () {
      const { driver, programs } = yield* playing({
        "list-domains": listing(
          shown("example.com"),
          shown("example.net", {
            ID: "175318297467890",
            Description: "",
            Username: "bo",
            "Contact email": "bo@example.net",
            Plan: "Gold",
            Disabled: "Manually",
            "IP address": "192.0.2.11 (On eth0)",
            Reseller: "partner",
          }),
        ),
      });
      const [jo, bo] = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.deepStrictEqual(jo, {
        id: "175318297412345",
        username: "joshop",
        domain: Domain.HostName.make("example.com"),
        name: "Jo",
        company: "",
        email: Domain.Email.make("jo@example.org"),
        plan: "Default Plan",
        ip: "192.0.2.10",
        suspended: false,
        since: Domain.CalendarDate.make("2025-04-02"),
        reseller: null,
        data: {},
      });
      assert.deepInclude(bo, {
        id: "175318297467890",
        username: "bo",
        name: "",
        plan: "Gold",
        ip: "192.0.2.11",
        suspended: true,
        reseller: "partner",
      });
      assert.deepStrictEqual(yield* programs, [listed]);
    }),
  );

  it.effect("tells its plans by what they are called", () =>
    Effect.gen(function* () {
      const { driver, programs } = yield* playing({
        "list-plans": json({
          command: "list-plans",
          status: "success",
          data: [
            plan("0", {
              name: "Default Plan",
              server_block_quota: "1048576",
              server_quota: "1 GiB",
              maximum_bw: "10737418240",
              maximum_doms: "0",
              maximum_mailbox: "5",
              maximum_dbs: "0",
            }),
            plan("17531", {
              name: "Gold",
              server_block_quota: "Unlimited",
              maximum_bw: "Unlimited",
              maximum_doms: "Unlimited",
              maximum_mailbox: "Unlimited",
            }),
          ],
        }),
      });
      const packages = yield* driver.packages?.(server) ?? Effect.die("There are no packages.");
      assert.deepStrictEqual(yield* programs, [["list-plans", { multiline: "" }]]);
      assert.deepStrictEqual(packages, [
        // It may have no domain besides the one that it is made for.
        { name: "Default Plan", limits: { disk: 1024, traffic: 10240, websites: 1, mailboxes: 5, databases: 0 } },
        {
          name: "Gold",
          limits: { disk: null, traffic: null, websites: null, mailboxes: null, databases: undefined },
        },
      ]);
    }),
  );
});
