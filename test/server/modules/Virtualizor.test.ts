import { NodeCrypto } from "@effect/platform-node";
import { assert, describe, it } from "@effect/vitest";
import { Array, Effect, Layer, Option, Record, Redacted, type Schema, String, Struct } from "effect";
import { Digest } from "effect/crypto";

import type { MachineAction } from "#domain/Modules";
import type { Account, Panel, Server } from "#server/modules/Panel";
import { virtualizor } from "#server/modules/panels/Virtualizor";

import { type Received, type Reply, simulate } from "../../support/http.ts";
import { account as shop, addressTaken, failureOf, server as other, unproven } from "../../support/panels.ts";

const server: Server = { ...other, username: "7yxkuq2k", secret: Redacted.make("pass&word") };

const fresh: Account = { ...shop, password: Redacted.make("s3cret&=x0") };
const account: Account = { ...fresh, data: { vpsid: "7", uid: "3" } };

const settings = { planId: 5, osId: 105, serverId: 0, ips: 1, cores: null, memoryMegabytes: null };

interface Turn {
  /** The method and the command. */
  readonly request: string;
  /** What the address says besides the command and the credentials. */
  readonly query: Readonly<Record<string, string>>;
  readonly form: Readonly<Record<string, string>>;
  readonly reply: Reply;
}

const credentials = ["act", "adminapikey", "adminapipass", "api", "apikey"];

const turn = (request: string, reply: Reply, query: Turn["query"] = {}, form: Turn["form"] = {}): Turn => ({
  request,
  query,
  form,
  reply,
});

const done: Reply = { body: '{"title":"Virtualizor","done":1,"timenow":"12:34:56"}' };
const failed = (message: string): Reply => ({ body: `{"title":"Virtualizor","error":{"1":"${message}"}}` });

const heardIn = ({ body, method, url }: Received): Omit<Turn, "reply"> => ({
  request: `${method} ${url.searchParams.get("act")}`,
  query: Record.fromEntries(Array.filter([...url.searchParams], ([name]) => !Array.contains(credentials, name))),
  form: Record.fromEntries(new URLSearchParams(body)),
});

/** Virtualizor as it speaks in a conversation, which is an answer to each request in turn. */
const converse = Effect.fnUntraced(function* (conversation: ReadonlyArray<Turn>, chosen: Schema.Json = settings) {
  const replies = conversation[Symbol.iterator]();
  const { http, received } = yield* simulate(() => replies.next().value?.reply ?? { status: 404, body: "" });
  const driver = yield* Effect.provide(virtualizor, yield* Layer.build(Layer.merge(http, NodeCrypto.layer)));
  return {
    driver,
    hypervisor: yield* driver.open(server, chosen),
    received,
    /** That everything was asked, and nothing else. */
    assertHeard: Effect.map(received, (requests) =>
      assert.deepStrictEqual(Array.map(requests, heardIn), Array.map(conversation, Struct.omit(["reply"]))),
    ),
  };
});

const machine = (vpsid: number, hostname = "example.com", uid = 3) =>
  `"${vpsid}":{"vpsid":"${vpsid}","hostname":"${hostname}","ip":"203.0.113.10","ram":"1024","cores":"2","space":"20","status":"1","serid":"0","uid":"${uid}","virt":"kvm"}`;
const listing = (machines: ReadonlyArray<string>, page = 1) =>
  turn(
    "GET vs",
    { body: `{"title":"Virtualizor","vs":{${Array.join(machines, ",")}},"vs_count":"${machines.length}"}` },
    { page: `${page}`, reslen: "50" },
  );
const nothingListed = turn(
  "GET vs",
  { body: '{"title":"Virtualizor","vs":[],"vs_count":"0"}' },
  { page: "1", reslen: "50" },
);

const users = (body: string) => turn("GET users", { body }, { email: "jo@example.org" });
const owner = users('{"users":{"3":{"uid":"3","email":"Jo@Example.org","type":"0","num_vs":"1"}}}');

const managed = (uid = 3) =>
  turn(
    "GET managevps",
    {
      body: `{"title":"Virtualizor","vps":{"vpsid":"7","hostname":"example.com","ram":"1024","cores":"2","space":"20","status":"1","virt":"kvm","serid":"1","uid":"${uid}","ips":["203.0.113.10"]}}`,
    },
    { vpsid: "7" },
  );

const creation = (form: Turn["form"] = {}, reply = done) =>
  turn(
    "POST addvs",
    reply,
    { changeserid: form["serid"] ?? "0" },
    {
      addvps: "1",
      serid: "0",
      uid: "3",
      plid: "5",
      osid: "105",
      hostname: "example.com",
      rootpass: "s3cret&=x0",
      num_ips: "1",
      noemail: "1",
      ...form,
    },
  );

const state = (running: string) => turn("GET vs", { body: `{"status":{"7":${running}}}` }, { vs_status: "7" });
const power = (action: string) => turn("GET vs", done, { action, serid: "0", vpsid: "7" });

describe("Virtualizor", () => {
  it.effect("lets wsctl in with an API pair and a signature made of its password, at the usual port", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* converse([listing([machine(1, "web01.example.com")])]);
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "GET");
      assert.strictEqual(request?.url.origin, "https://panel.example.net:4085");
      assert.strictEqual(request?.url.pathname, "/index.php");
      assert.isTrue(request?.isVerified);
      const parameters = request?.url.searchParams;
      assert.deepStrictEqual(
        [parameters?.get("act"), parameters?.get("page"), parameters?.get("reslen")],
        ["vs", "1", "1"],
      );
      assert.deepStrictEqual(
        [parameters?.get("adminapikey"), parameters?.get("adminapipass"), parameters?.get("api")],
        ["7yxkuq2k", "pass&word", "json"],
      );
      const signature = parameters?.get("apikey") ?? "";
      assert.match(signature, /^[a-z0-9]{8}[0-9a-f]{32}$/);
      const salt = String.slice(0, 8)(signature);
      const hash = yield* Digest.Digest.use((digest) =>
        digest.digestHex(Digest.md5, new TextEncoder().encode(`pass&word${salt}`)),
      ).pipe(Effect.provide(yield* Layer.build(NodeCrypto.layer)));
      assert.strictEqual(signature, `${salt}${hash}`);
    }),
  );

  it.effect("signs each request anew", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* converse([listing([]), listing([])]);
      yield* driver.test(server);
      yield* driver.test(server);
      const [first, second] = Array.map(yield* received, ({ url }) => url.searchParams.get("apikey"));
      assert.notStrictEqual(first, second);
    }),
  );

  it.effect.each([
    [{ status: 500, body: "" }, "Unreachable", "Virtualizor answered with status 500."],
    [{ body: "<html></html>" }, "Unreachable", "The answer makes no sense (status 200)."],
    [failed("Invalid API Key"), "Refused", "Invalid API Key"],
    [
      { body: '{"error":["Cannot reset default API key and Pass"]}' },
      "Refused",
      "Cannot reset default API key and Pass",
    ],
  ] as const)("says with %j that it is not ready", ([reply, reason, detail]) =>
    Effect.gen(function* () {
      const { driver } = yield* converse([turn("GET vs", reply, { page: "1", reslen: "1" })]);
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), { reason, detail });
    }),
  );
});

describe("A machine of Virtualizor", () => {
  it.effect("is made for the user of the owner, and found in the list for its ID", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        owner,
        listing([machine(4, "other.example.com")]),
        creation(),
        listing([machine(4, "other.example.com"), machine(7)]),
      ]);
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "root", data: { vpsid: "7", uid: "3" } });
      yield* assertHeard;
    }),
  );

  it.effect("makes the user of an owner who has none", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        users('{"users":[]}'),
        turn(
          "POST adduser",
          { body: '{"done":1,"uid":3}' },
          {},
          { adduser: "1", newemail: "jo@example.org", newpass: "s3cret&=x0", priority: "0", fname: "Jo" },
        ),
        nothingListed,
        creation(),
        listing([machine(7)]),
      ]);
      yield* hypervisor.create(fresh);
      yield* assertHeard;
    }),
  );

  it.effect("finds the user that an earlier attempt has made", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        users('{"users":{"8":{"uid":"8","email":"jo@example.org.uk"}}}'),
        turn(
          "POST adduser",
          failed("The email address is already in use"),
          {},
          {
            adduser: "1",
            newemail: "jo@example.org",
            newpass: "s3cret&=x0",
            priority: "0",
            fname: "Jo",
          },
        ),
        owner,
        nothingListed,
        creation(),
        listing([machine(7)]),
      ]);
      yield* hypervisor.create(fresh);
      yield* assertHeard;
    }),
  );

  it.effect(
    "goes to the user of the other machines of a customer, and to no other whose address may be a stranger's",
    () =>
      Effect.gen(function* () {
        const { assertHeard, hypervisor } = yield* converse([
          owner,
          owner,
          nothingListed,
          creation({ uid: "9" }),
          listing([machine(7, "example.com", 9)]),
        ]);
        assert.deepStrictEqual(yield* failureOf(hypervisor.create(unproven(fresh))), addressTaken);
        assert.deepStrictEqual(yield* hypervisor.create(unproven(fresh, [{}, { vpsid: "4", uid: "9" }])), {
          username: "root",
          data: { vpsid: "7", uid: "9" },
        });
        yield* assertHeard;
      }),
  );

  it.effect("is found if it was made already and the answer got lost", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([owner, listing([machine(7, "example.com", 9), machine(7)])]);
      assert.deepStrictEqual(yield* hypervisor.create(fresh), { username: "root", data: { vpsid: "7", uid: "3" } });
      yield* assertHeard;
      // Without a user of its customer, nothing is made to look for it.
      const left = yield* converse([owner, listing([machine(7)]), owner]);
      const own = Option.some({ username: "root", data: { vpsid: "7", uid: "3" } });
      assert.deepStrictEqual(yield* left.hypervisor.earlier(fresh), own);
      assert.deepStrictEqual(yield* left.hypervisor.earlier(unproven(fresh)), Option.none());
      yield* left.assertHeard;
    }),
  );

  it.effect("is looked for on every page of the list", () =>
    Effect.gen(function* () {
      const full = Array.map(Array.range(100, 149), (vpsid) => machine(vpsid, `vm${vpsid}.example.com`));
      const { assertHeard, hypervisor } = yield* converse([owner, listing(full), listing([machine(7)], 2)]);
      yield* hypervisor.create(fresh);
      yield* assertHeard;
    }),
  );

  it.effect("is not taken for another if there are two with its host name", () =>
    Effect.gen(function* () {
      const { hypervisor } = yield* converse([owner, listing([machine(7), machine(8)])]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "The user 3 has several machines with the host name example.com.",
      });
    }),
  );

  it.effect("is looked for again later if Virtualizor does not list it yet", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([owner, nothingListed, creation(), nothingListed]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Unreachable",
        detail: "Virtualizor does not list the new machine yet.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("is not made if Virtualizor refuses, which says why", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        owner,
        nothingListed,
        creation({}, failed(" There are not enough free IPs ")),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create(fresh)), {
        reason: "Refused",
        detail: "There are not enough free IPs",
      });
      yield* assertHeard;
    }),
  );

  it.effect("has what the product and the customer chose, in gigabytes, and its user name without a domain", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          owner,
          nothingListed,
          creation({
            hostname: "joshop",
            osid: "200",
            serid: "2",
            cores: "4",
            ram: "2048",
            space: "40",
            bandwidth: "0",
          }),
          listing([machine(7, "joshop")]),
        ],
        { ...settings, cores: 2, memoryMegabytes: 2048 },
      );
      const chosen = { osId: "200", serverId: "2", cores: "4", disk: "40", traffic: "unlimited", backups: "weekly" };
      yield* hypervisor.create({ ...fresh, domain: null, options: chosen });
      yield* assertHeard;
    }),
  );

  it.effect.each([
    [{ disk: "1.5" }, "Virtualizor takes the disk in whole gigabytes."],
    [{ disk: "unlimited" }, "The disk of a machine cannot be unlimited."],
    [{ traffic: "lots" }, "The option traffic says lots, where the panel needs a number or unlimited."],
  ] as const)("is not made with %j", ([options, detail]) =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.create({ ...fresh, options })), { reason: "Refused", detail });
      yield* assertHeard;
    }),
  );

  it.effect("is suspended and unsuspended, if it belongs to its user", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        managed(),
        turn("GET vs", done, { suspend: "7" }),
        managed(),
        turn("GET vs", done, { unsuspend: "7" }),
        managed(9),
      ]);
      yield* hypervisor.suspend(account, "overdue");
      yield* hypervisor.unsuspend(account);
      assert.deepStrictEqual(yield* failureOf(hypervisor.suspend(account, "overdue")), {
        reason: "Refused",
        detail: "The machine 7 belongs to another user of Virtualizor.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("must be known to be changed", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        turn("GET managevps", failed("Invalid VPS ID"), { vpsid: "7" }),
      ]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.unsuspend(fresh)), {
        reason: "Refused",
        detail: "It is not known which machine the service has.",
      });
      assert.deepStrictEqual(yield* failureOf(hypervisor.unsuspend(account)), {
        reason: "Refused",
        detail: "Invalid VPS ID",
      });
      yield* assertHeard;
    }),
  );

  it.effect("is deleted, and then it is gone", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing([machine(7)]),
        turn("GET vs", done, { delete: "7" }),
        listing([machine(4, "other.example.com")]),
      ]);
      yield* hypervisor.terminate(account);
      yield* hypervisor.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("is deleted if the answer to its deletion got lost", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        listing([machine(7)]),
        turn("GET vs", failed("The VPS is being deleted"), { delete: "7" }),
        nothingListed,
      ]);
      yield* hypervisor.terminate(account);
      yield* assertHeard;
    }),
  );

  it.effect("is not deleted if it has another user now", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([listing([machine(7, "example.com", 9)])]);
      assert.deepStrictEqual(yield* failureOf(hypervisor.terminate(account)), {
        reason: "Refused",
        detail: "The machine 7 belongs to another user of Virtualizor.",
      });
      yield* assertHeard;
    }),
  );

  it.effect("gets what the options give it, without its plan", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse(
        [
          managed(),
          turn(
            "POST editvs",
            done,
            { vpsid: "7" },
            { vpsid: "7", editvps: "1", cores: "2", ram: "4096", space: "1024", bandwidth: "500" },
          ),
        ],
        { ...settings, cores: 2 },
      );
      yield* hypervisor.change({
        ...account,
        options: { memoryMegabytes: "4096", disk: "1024", traffic: "500", planId: "9" },
      });
      yield* assertHeard;
    }),
  );

  it.effect("keeps everything if neither the product nor the options say more than the plan", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([managed()]);
      yield* hypervisor.change(account);
      yield* assertHeard;
    }),
  );

  it.effect("changes no password, and gives no link to sign in", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([]);
      assert.isUndefined(hypervisor.setPassword);
      assert.isUndefined(hypervisor.newPassword);
      assert.isUndefined(hypervisor.login);
      yield* assertHeard;
    }),
  );

  it.effect("tells how full its disk is and how much traffic it had, in megabytes", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        managed(),
        turn(
          "GET vps_stats",
          {
            body: `{"title":"VPS Statistics","vps_data":{"K_7":{"vpsid":7,"vps_name":"v1007","hostname":"example.com","status":1,"used_cpu":3.45,"used_ram":512,"ram":2048,"used_disk":12.5,"disk":50,"used_bandwidth":24.1,"bandwidth":500,"net_in":1248576,"net_out":2497152}},"month":{"current_month":"202612"}}`,
          },
          { vpsid: "7" },
        ),
        managed(),
        turn(
          "GET vps_stats",
          {
            body: '{"vps_data":{"K_7":{"vpsid":"7","used_disk":"1","disk":"20","used_bandwidth":"0","bandwidth":"0"}}}',
          },
          { vpsid: "7" },
        ),
        managed(),
        turn("GET vps_stats", { body: '{"vps_data":[]}' }, { vpsid: "7" }),
      ]);
      const usage = hypervisor.usage ?? (() => Effect.die("Virtualizor tells what is used."));
      assert.deepStrictEqual(yield* usage(account), {
        diskMegabytes: 12_800,
        diskLimit: 51_200,
        trafficMegabytes: 24_678,
        trafficLimit: 512_000,
      });
      assert.deepStrictEqual(yield* usage(account), {
        diskMegabytes: 1024,
        diskLimit: 20_480,
        trafficMegabytes: 0,
        trafficLimit: null,
      });
      assert.deepStrictEqual(yield* failureOf(usage(account)), {
        reason: "Refused",
        detail: "Virtualizor has no statistics of the machine on its active server.",
      });
      yield* assertHeard;
    }),
  );
});

/** Does what the driver offers for machines, which it must offer. */
const acting = (hypervisor: Panel, action: MachineAction) =>
  Effect.flatMap(Effect.orDie(Effect.fromNullishOr(hypervisor.act?.[action])), (run) => run(account));

describe("What can be done to a machine of Virtualizor", () => {
  it.effect("starts it, if it is off", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        managed(),
        state('"0"'),
        power("start"),
        managed(),
        state("1"),
      ]);
      yield* acting(hypervisor, "start");
      yield* acting(hypervisor, "start");
      yield* assertHeard;
    }),
  );

  it.effect("shuts it down by asking its system, and only if it runs", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        managed(),
        state('"1"'),
        power("stop"),
        managed(),
        state('"0"'),
      ]);
      yield* acting(hypervisor, "shutdown");
      yield* acting(hypervisor, "shutdown");
      yield* assertHeard;
    }),
  );

  it.effect("restarts it, or starts it if it is off", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        managed(),
        state('"1"'),
        power("restart"),
        managed(),
        state('"0"'),
        power("start"),
      ]);
      yield* acting(hypervisor, "reboot");
      yield* acting(hypervisor, "reboot");
      yield* assertHeard;
    }),
  );

  it.effect("installs its system anew, with the password of the service", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        managed(),
        turn(
          "POST rebuild",
          { body: '{"title":"Virtualizor","done":1,"actid":"12345"}' },
          {},
          { reos: "1", vpsid: "7", osid: "105", newpass: "s3cret&=x0", conf: "s3cret&=x0" },
        ),
      ]);
      yield* acting(hypervisor, "reinstall");
      yield* assertHeard;
    }),
  );

  it.effect("says why Virtualizor refuses", () =>
    Effect.gen(function* () {
      const { assertHeard, hypervisor } = yield* converse([
        managed(),
        state('"0"'),
        turn("GET vs", failed("The VPS is suspended"), { action: "start", serid: "0", vpsid: "7" }),
      ]);
      assert.deepStrictEqual(yield* failureOf(acting(hypervisor, "start")), {
        reason: "Refused",
        detail: "The VPS is suspended",
      });
      yield* assertHeard;
    }),
  );
});
