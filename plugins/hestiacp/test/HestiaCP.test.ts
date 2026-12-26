import { assert, layer } from "@effect/vitest";
import { Domain, type Panel } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Received, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, DateTime, Effect, Option, Predicate, Record, Redacted, type Schema } from "effect";

import { hestiacp } from "../src/HestiaCP.ts";

const { account, givePassword, play, server } = Panels;

/** How a command ended, as the API tells it: in a header, with the status that follows from it. */
const exit = (code: number, body = ""): Reply => ({
  status: code === 0 ? 200 : code === 2 ? 422 : [5, 6, 9, 10].includes(code) ? 401 : 400,
  headers: { "Hestia-Exit-Code": `${code}` },
  body,
});

const done = exit(0);

/** A user as `v-list-user` and `v-list-users` write one, with fewer of its values. */
const userIn = (name: string, values: Readonly<Record<string, string>>): string =>
  `    "${name}": {\n${Array.join(
    Array.map(
      Record.toEntries({
        NAME: "Jo",
        PACKAGE: "default",
        WEB_DOMAINS: "1",
        DISK_QUOTA: "1000",
        BACKUPS: "3",
        BANDWIDTH: "10000",
        CONTACT: "jo@example.org",
        ROLE: "user",
        SUSPENDED: "no",
        U_DISK: "0",
        U_BANDWIDTH: "0",
        U_WEB_DOMAINS: "1",
        LANGUAGE: "en",
        TIME: "10:15:02",
        DATE: "2025-04-02",
        ...values,
      }),
      ([key, value]) => `        "${key}": "${value}"`,
    ),
    ",\n",
  )}\n        }`;

const users = (...each: ReadonlyArray<string>): Reply => exit(0, `{\n${Array.join(each, ",\n")}\n}`);

const parametersOf = ({ body }: Received): Readonly<Record<string, string>> =>
  Record.fromEntries(new URLSearchParams(body));

/** The command and its arguments. */
const commandOf = (parameters: Readonly<Record<string, string>>): ReadonlyArray<string> => [
  parameters["cmd"] ?? "",
  ...Array.takeWhile(
    Array.makeBy(13, (index) => parameters[`arg${index + 1}`]),
    Predicate.isNotUndefined,
  ),
];

type Answer = Reply | ((command: ReadonlyArray<string>) => Reply);

/** A HestiaCP that answers each command, and the commands that it was given. */
const playing = Effect.fnUntraced(function* (answers: Readonly<Record<string, Answer>>) {
  const { calls, driver, received } = yield* play(hestiacp, {
    "": (request) => {
      const command = commandOf(parametersOf(request));
      const answer = answers[command[0] ?? ""] ?? { status: 500, body: "" };
      return Predicate.isFunction(answer) ? answer(command) : answer;
    },
  });
  return {
    driver,
    received,
    commands: Effect.map(
      calls,
      Array.map(([, parameters]) => commandOf(parameters)),
    ),
  };
});

const open = (answers: Readonly<Record<string, Answer>>, settings: Schema.Json = { package: "default", ip: "" }) =>
  Effect.gen(function* () {
    const { commands, driver } = yield* playing(answers);
    return { commands, panel: yield* driver.open(server, settings) };
  });

/** A user that tells little more than its name. */
const listed = (username: string, values: Partial<Panel.Listed>): Panel.Listed => ({
  id: username,
  username,
  domain: null,
  name: "",
  company: "",
  email: null,
  plan: "default",
  ip: "",
  suspended: false,
  since: null,
  reseller: null,
  data: {},
  ...values,
});

const backupsOf = ({ backups }: Panel.Panel) =>
  backups === undefined ? Effect.die("There are no backups.") : Effect.succeed(backups);

const archive = "joshop.2025-01-14_05-10-02.tar";

/** One backup without mail, at a server whose clock shows the time of Berlin. */
const shelf = {
  "v-list-user-backups": exit(
    0,
    `{"${archive}": {"TYPE": "local", "SIZE": "312", "WEB": "example.com", "DNS": "example.com", "MAIL": "", "DB": "joshop_shop", "CRON": "", "UDIR": "", "RUNTIME": "1", "TIME": "05:10:02", "DATE": "2025-01-14"}}`,
  ),
  "v-get-sys-timezone": exit(0, "Europe/Berlin"),
};

const config = exit(0, '{\n    "config": {\n        "API": "yes",\n        "API_SYSTEM": "1"\n    }\n}');

/** A package as HestiaCP lists it, under its name. */
const packageIn = (name: string, values: string) => `"${name}": {${values}, "BACKUPS": "1"}`;

layer(database())("HestiaCP", (it) => {
  it.effect("runs commands with an access key", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* playing({ "v-list-sys-config": config });
      yield* driver.test(server);
      yield* driver.test({ ...server, port: 443, verified: false });
      const [usual, other] = yield* received;
      assert.strictEqual(usual?.method, "POST");
      assert.strictEqual(usual?.url.href, "https://panel.example.net:8083/api/");
      assert.deepStrictEqual(usual && parametersOf(usual), {
        access_key: "reseller",
        secret_key: "TOKEN123",
        cmd: "v-list-sys-config",
        arg1: "json",
      });
      assert.isTrue(usual?.isVerified);
      assert.strictEqual(other?.url.host, "panel.example.net");
      assert.isFalse(other?.isVerified);
    }),
  );

  it.effect("says why it is not let in, and when it may be later", () =>
    Effect.gen(function* () {
      const test = Effect.fnUntraced(function* (answer: Reply) {
        const { driver } = yield* playing({ "v-list-sys-config": answer });
        return yield* failureOf(driver.test(server));
      });
      assert.deepStrictEqual(yield* test(exit(9, "Error: Authentication failed")), {
        reason: "Refused",
        detail: "Error: Authentication failed (code 9)",
      });
      assert.deepStrictEqual(yield* test(exit(10, "Error: IP is not allowed to connect with API")), {
        reason: "Refused",
        detail: "Error: IP is not allowed to connect with API (code 10)",
      });
      assert.deepStrictEqual(yield* test(exit(11)), { reason: "Refused", detail: "HestiaCP refused. (code 11)" });
      assert.deepStrictEqual(yield* test(exit(14, "Error: LA is too high")), {
        reason: "Unreachable",
        detail: "Error: LA is too high (code 14)",
      });
      assert.deepStrictEqual(yield* test({ status: 404, body: "<html>Not Found</html>" }), {
        reason: "Unreachable",
        detail: "HestiaCP answered with status 404.",
      });
    }),
  );

  it.effect("makes a user with the package, the name and the language of its owner, and its domain", () =>
    Effect.gen(function* () {
      const answers = { "v-add-user": done, "v-change-user-language": done, "v-add-domain": done };
      const { commands, panel } = yield* open(answers);
      assert.deepStrictEqual(yield* panel.create(account), { username: "joshop", data: {} });
      assert.deepStrictEqual(yield* commands, [
        ["v-add-user", "joshop", "s3cret&=x", "jo@example.org", "default", "Jo"],
        ["v-change-user-language", "joshop", "en"],
        ["v-add-domain", "joshop", "example.com"],
      ]);
      const chosen = yield* open(answers, { package: "default", ip: "192.0.2.99" });
      yield* chosen.panel.create({
        ...account,
        owner: { ...account.owner, language: "pt-BR" },
        options: { package: "gold" },
      });
      assert.deepStrictEqual(yield* chosen.commands, [
        ["v-add-user", "joshop", "s3cret&=x", "jo@example.org", "gold", "Jo"],
        ["v-change-user-language", "joshop", "pt-br"],
        ["v-add-domain", "joshop", "example.com", "192.0.2.99"],
      ]);
    }),
  );

  it.effect("makes a user without a domain, and leaves out of a name what HestiaCP does not take", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({ "v-add-user": done, "v-change-user-language": done });
      yield* panel.create({ ...account, domain: null, owner: { ...account.owner, name: `Jo "the Shop" <O'Neil>\\` } });
      yield* panel.create({ ...account, domain: null, owner: { ...account.owner, name: `"'` } });
      assert.deepStrictEqual(yield* commands, [
        ["v-add-user", "joshop", "s3cret&=x", "jo@example.org", "default", "Jo the Shop ONeil"],
        ["v-change-user-language", "joshop", "en"],
        ["v-add-user", "joshop", "s3cret&=x", "jo@example.org", "default"],
        ["v-change-user-language", "joshop", "en"],
      ]);
    }),
  );

  it.effect("gives no password that HestiaCP would read from a file", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({});
      const file = { ...account, password: Redacted.make("/tmp/secret") };
      assert.strictEqual((yield* failureOf(panel.create(file))).reason, "Refused");
      assert.strictEqual((yield* failureOf(givePassword(panel, file))).reason, "Refused");
      assert.deepStrictEqual(yield* commands, []);
    }),
  );

  it.effect("finds the user and the domain that it made if the answer got lost, and not someone else's", () =>
    Effect.gen(function* () {
      const exists = exit(4, "Error: user joshop exists");
      const full = exit(8, "Error: WEB_DOMAINS limit is reached :: upgrade user package");
      const again = yield* open({
        "v-add-user": exists,
        "v-list-user": users(userIn("joshop", {})),
        "v-change-user-language": done,
        "v-add-domain": full,
        "v-list-web-domain": exit(0, '{\n    "example.com": {\n        "IP": "192.0.2.10"\n    }\n}'),
      });
      yield* again.panel.create(account);
      assert.deepStrictEqual(Array.map(yield* again.commands, Array.take(2)), [
        ["v-add-user", "joshop"],
        ["v-list-user", "joshop"],
        ["v-change-user-language", "joshop"],
        ["v-add-domain", "joshop"],
        ["v-list-web-domain", "joshop"],
      ]);

      assert.deepStrictEqual(yield* again.panel.earlier(account), Option.some({ username: "joshop", data: {} }));
      const nobody = yield* open({ "v-list-user": exit(3, "Error: user joshop doesn't exist") });
      assert.deepStrictEqual(yield* nobody.panel.earlier(account), Option.none());

      const someone = yield* open({
        "v-add-user": exists,
        "v-list-user": users(userIn("joshop", { CONTACT: "bo@example.org" })),
      });
      assert.deepStrictEqual(yield* failureOf(someone.panel.create(account)), {
        reason: "Refused",
        detail: "Error: user joshop exists (code 4)",
      });
      assert.deepStrictEqual(yield* someone.panel.earlier(account), Option.none());

      const elsewhere = yield* open({
        "v-add-user": done,
        "v-change-user-language": done,
        "v-add-domain": exit(4, "Error: web domain example.com exists"),
        "v-list-web-domain": exit(3, "Error: web domain example.com doesn't exist"),
      });
      assert.deepStrictEqual(yield* failureOf(elsewhere.panel.create(account)), {
        reason: "Refused",
        detail: "Error: web domain example.com exists (code 4)",
      });
    }),
  );

  it.effect("suspends a user, who may be suspended already", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({ "v-suspend-user": done });
      yield* panel.suspend(account, "Unpaid");
      assert.deepStrictEqual(yield* commands, [["v-suspend-user", "joshop"]]);

      const already = yield* open({
        "v-suspend-user": exit(5, "Error: user joshop is suspended"),
        "v-list-user": users(userIn("joshop", { SUSPENDED: "yes" })),
      });
      yield* already.panel.suspend(account, "Unpaid");

      const not = yield* open({
        "v-suspend-user": exit(10, "Error: user joshop is protected"),
        "v-list-user": users(userIn("joshop", {})),
      });
      assert.strictEqual((yield* failureOf(not.panel.suspend(account, "Unpaid"))).reason, "Refused");
    }),
  );

  it.effect("lifts a suspension only where there is one", () =>
    Effect.gen(function* () {
      const suspended = yield* open({
        "v-list-user": users(userIn("joshop", { SUSPENDED: "yes" })),
        "v-unsuspend-user": done,
      });
      yield* suspended.panel.unsuspend(account);
      assert.deepStrictEqual(yield* suspended.commands, [
        ["v-list-user", "joshop", "json"],
        ["v-unsuspend-user", "joshop"],
      ]);

      const active = yield* open({ "v-list-user": users(userIn("joshop", {})) });
      yield* active.panel.unsuspend(account);
      assert.deepStrictEqual(yield* active.commands, [["v-list-user", "joshop", "json"]]);
    }),
  );

  it.effect("deletes a user, who may be gone already", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({ "v-delete-user": done });
      yield* panel.terminate(account);
      assert.deepStrictEqual(yield* commands, [["v-delete-user", "joshop"]]);

      const gone = yield* open({ "v-delete-user": exit(3, "Error: user joshop doesn't exist") });
      yield* gone.panel.terminate(account);

      const busy = yield* open({ "v-delete-user": exit(14, "Error: LA is too high") });
      assert.strictEqual((yield* failureOf(busy.panel.terminate(account))).reason, "Unreachable");
    }),
  );

  it.effect("gives a user another package, unless it uses more than that allows", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({ "v-change-user-package": done });
      yield* panel.change({ ...account, options: { package: "gold" } });
      yield* panel.change(account);
      assert.deepStrictEqual(yield* commands, [
        ["v-change-user-package", "joshop", "gold"],
        ["v-change-user-package", "joshop", "default"],
      ]);

      const small = yield* open({ "v-change-user-package": exit(8, "Error: Package doesn't cover DISK usage") });
      assert.deepStrictEqual(yield* failureOf(small.panel.change(account)), {
        reason: "Refused",
        detail: "Error: Package doesn't cover DISK usage (code 8)",
      });
    }),
  );

  it.effect("gives a user a new password", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({ "v-change-user-password": done });
      yield* givePassword(panel, account);
      assert.deepStrictEqual(yield* commands, [["v-change-user-password", "joshop", "s3cret&=x"]]);
    }),
  );

  it.effect("tells what a user uses, in megabytes", () =>
    Effect.gen(function* () {
      const { panel } = yield* open({
        "v-list-user": users(
          userIn("joshop", { U_DISK: "120", DISK_QUOTA: "unlimited", U_BANDWIDTH: "348", BANDWIDTH: "10240" }),
        ),
      });
      assert.deepStrictEqual(yield* panel.usage?.(account) ?? Effect.die("There is no usage."), {
        diskMegabytes: 120,
        diskLimit: null,
        trafficMegabytes: 348,
        trafficLimit: 10240,
      });

      const garbled = yield* open({ "v-list-user": exit(0, '{ "joshop": { "NAME": "Jo "Shop"" } }') });
      assert.deepStrictEqual(yield* failureOf(garbled.panel.usage?.(account) ?? Effect.die("There is no usage.")), {
        reason: "Unreachable",
        detail: "The answer makes no sense.",
      });
    }),
  );

  it.effect("lists its users with their first domain, and leaves out administrators", () =>
    Effect.gen(function* () {
      const domains: Readonly<Record<string, Reply>> = {
        joshop: exit(
          0,
          '{\n    "example.com": {\n        "IP": "192.0.2.10",\n        "SUSPENDED": "no"\n    },\n    "example.net": {\n        "IP": "192.0.2.11",\n        "SUSPENDED": "no"\n    }\n}',
        ),
        bo: exit(0, "[]"),
      };
      const { commands, driver } = yield* playing({
        "v-list-users": users(
          userIn("admin", { ROLE: "admin", CONTACT: "admin@example.net" }),
          userIn("joshop", { PACKAGE: "gold" }),
          userIn("bo", { NAME: "", CONTACT: "", SUSPENDED: "yes", DATE: "" }),
          userIn("dns", { ROLE: "dns-cluster" }),
        ),
        "v-list-web-domains": ([, username]) => domains[username ?? ""] ?? exit(3),
      });
      assert.deepStrictEqual(yield* driver.accounts?.(server) ?? Effect.die("There is no list."), [
        listed("joshop", {
          domain: Domain.HostName.make("example.com"),
          name: "Jo",
          email: Domain.Email.make("jo@example.org"),
          plan: "gold",
          ip: "192.0.2.10",
          since: Domain.CalendarDate.make("2025-04-02"),
        }),
        listed("bo", { suspended: true }),
      ]);
      assert.deepStrictEqual(Array.map(yield* commands, Array.take(2)), [
        ["v-list-users", "json"],
        ["v-list-web-domains", "joshop"],
        ["v-list-web-domains", "bo"],
      ]);
    }),
  );

  it.effect("tells its packages, with the mailboxes of all their domains", () =>
    Effect.gen(function* () {
      const { commands, driver } = yield* playing({
        "v-list-user-packages": exit(
          0,
          `{${packageIn(
            "default",
            '"WEB_DOMAINS": "3", "MAIL_DOMAINS": "2", "MAIL_ACCOUNTS": "5", "DATABASES": "1", "DISK_QUOTA": "10240", "BANDWIDTH": "102400"',
          )}, ${packageIn(
            "gold",
            '"WEB_DOMAINS": "unlimited", "MAIL_DOMAINS": "unlimited", "MAIL_ACCOUNTS": "5", "DATABASES": "unlimited", "DISK_QUOTA": "unlimited", "BANDWIDTH": "unlimited"',
          )}, ${packageIn(
            "web",
            '"WEB_DOMAINS": "1", "MAIL_DOMAINS": "0", "MAIL_ACCOUNTS": "unlimited", "DATABASES": "0", "DISK_QUOTA": "512", "BANDWIDTH": "1024"',
          )}}`,
        ),
      });
      const packages = yield* driver.packages?.(server) ?? Effect.die("There are no packages.");
      assert.deepStrictEqual(yield* commands, [["v-list-user-packages", "json"]]);
      assert.deepStrictEqual(packages, [
        { name: "default", limits: { disk: 10240, traffic: 102400, websites: 3, mailboxes: 10, databases: 1 } },
        { name: "gold", limits: { disk: null, traffic: null, websites: null, mailboxes: null, databases: null } },
        { name: "web", limits: { disk: 512, traffic: 1024, websites: 1, mailboxes: 0, databases: 0 } },
      ]);
    }),
  );

  it.effect("tells the backups of a user in the time of the server, and how many are kept", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({ ...shelf, "v-list-user": users(userIn("joshop", {})) });
      assert.deepStrictEqual<unknown>(yield* (yield* backupsOf(panel)).all(account), {
        backups: [
          {
            id: archive,
            madeAt: DateTime.makeUnsafe("2025-01-14T04:10:02Z"),
            parts: ["files", "databases"],
            megabytes: 312,
          },
        ],
        most: 3,
      });
      assert.sameDeepMembers(
        [...(yield* commands)],
        [["v-list-user-backups", "joshop", "json"], ["v-list-user", "joshop", "json"], ["v-get-sys-timezone"]],
      );
    }),
  );

  it.effect("puts a backup and what is brought back into the queue, unless it waits there already", () =>
    Effect.gen(function* () {
      const { commands, panel } = yield* open({
        "v-schedule-user-backup": exit(4, "Error: An existing backup is already running."),
        "v-schedule-user-restore": done,
      });
      const backups = yield* backupsOf(panel);
      assert.deepStrictEqual(backups.passwords, ["mail"]);
      yield* backups.make?.(account) ?? Effect.die("No backup can be made.");
      yield* backups.restore(account, archive, ["files"]);
      yield* backups.restore(account, archive, ["databases", "mail"]);
      assert.deepStrictEqual(yield* commands, [
        ["v-schedule-user-backup", "joshop"],
        ["v-schedule-user-restore", "joshop", archive, "*", "no", "no", "no", "no", "*"],
        ["v-schedule-user-restore", "joshop", archive, "no", "no", "*", "*", "no", "no"],
      ]);
      const off = yield* open({ "v-schedule-user-backup": exit(11, "Error: user backups are disabled") });
      const refusing = (yield* backupsOf(off.panel)).make?.(account) ?? Effect.die("No backup can be made.");
      assert.strictEqual((yield* failureOf(refusing)).reason, "Refused");
    }),
  );

  it.effect("reads in the log of a user what has become of a backup that was brought back", () =>
    Effect.gen(function* () {
      const since = DateTime.makeUnsafe("2025-01-15T12:00:00Z");
      const outcome = (time: string, level: string, message: string) =>
        Effect.gen(function* () {
          const entry = `{"DATE":"2025-01-15","TIME":"${time}","LEVEL":"${level}","CATEGORY":"Backup","MESSAGE":"${message}"}`;
          const { panel } = yield* open({ ...shelf, "v-list-user-log": exit(0, `{"1":${entry}}`) });
          return yield* (yield* backupsOf(panel)).restored(account, archive, since);
        });
      const brought = `Restored backup contents (Archive: ${archive}).`;
      assert.strictEqual(yield* outcome("13:04:00", "Info", brought), "done");
      assert.strictEqual(yield* outcome("11:04:00", "Info", brought), "running");
      assert.strictEqual(
        yield* outcome("13:04:00", "Info", "Restored backup contents (Archive: other.tar)."),
        "running",
      );
      const partly = `Restored backup with failed databases (Archive: ${archive}, DB: joshop_shop).`;
      assert.strictEqual(yield* outcome("13:04:00", "Error", partly), "failed");
    }),
  );
});
