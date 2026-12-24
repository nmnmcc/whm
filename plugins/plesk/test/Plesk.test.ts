import { assert, layer } from "@effect/vitest";
import { Domain, type Panel } from "@nmnmcc/wsctl/plugin";
import { database, failureOf, Panels, type Reply } from "@nmnmcc/wsctl/plugin/testing";
import { Array, Effect, Option, pipe, Redacted, Schema, String } from "effect";

import { plesk } from "../src/Plesk.ts";

const { account: shop, givePassword, play, server } = Panels;

const account: Panel.Account = {
  ...shop,
  owner: {
    ...shop.owner,
    name: "Jo <Doe>",
    company: "Jo & Co",
    language: "pt-BR",
    country: Domain.CountryCode.make("BR"),
  },
  username: "jo",
  password: Redacted.make("s3cret<&>"),
  data: { customerId: "7", webspaceId: "12" },
};
const fresh: Panel.Account = { ...account, data: {} };

const done = (inner = "") => `<result><status>ok</status>${inner}</result>`;
const failed = (code: number, text: string) =>
  `<result><status>error</status><errcode>${code}</errcode><errtext>${text}</errtext></result>`;

const portuguese = done("<info><id>pt-BR</id><lang>PORTUGUESE</lang><used>0</used><enabled>true</enabled></info>");
const nameIsTaken = failed(1007, "User account with login name jo already exists.");
const domainIsTaken = failed(1007, "Domain already exists.");

const start = '<?xml version="1.0" encoding="UTF-8"?><packet>';
const end = "</packet>";

/** A request without what is the same in all of them. */
const contentOf = ({ body }: { readonly body: string }) => String.slice(start.length, -end.length)(body);

/** The operator and the operation of a request. */
const nameOf = (content: string): readonly [operator: string, operation: string] => {
  const [, operator = "", operation = ""] = /^<([a-z_-]+)><([a-z_-]+)>/.exec(content) ?? [];
  return [operator, operation];
};

/** Plesk that always gives the same answer. */
const answering = (reply: Reply) => play(plesk, () => reply);

/** Plesk with results by operator and operation, as in `webspace add`. */
const answeringWith = Effect.fnUntraced(function* (results: Readonly<Record<string, string>>) {
  const { driver, received } = yield* play(plesk, (request): Reply => {
    const [operator, operation] = nameOf(contentOf(request));
    const result = results[`${operator} ${operation}`];
    if (result === undefined) return { status: 500, body: "" };
    return {
      body: `<?xml version="1.0" encoding="UTF-8"?>
<packet version="1.6.9.1">
  <${operator}>
    <${operation}>${result}</${operation}>
  </${operator}>
</packet>`,
    };
  });
  const packets = Effect.map(received, Array.map(contentOf));
  return {
    driver,
    packets,
    operations: Effect.map(
      packets,
      Array.map((packet) => Array.join(nameOf(packet), " ")),
    ),
  };
});

const open = Effect.fnUntraced(function* (
  results: Readonly<Record<string, string>>,
  { ip = "", on = server, reseller = false } = {},
) {
  const { driver, ...rest } = yield* answeringWith(results);
  return { panel: yield* driver.open(on, { plan: reseller ? "Agency" : "Default Domain", ip, reseller }), ...rest };
});

const customerAdd =
  "<customer><add><gen_info><cname>Jo &amp; Co</cname><pname>Jo &lt;Doe&gt;</pname><login>jo</login>" +
  "<passwd>s3cret&lt;&amp;&gt;</passwd><email>jo@example.org</email><country>BR</country><locale>pt-BR</locale>" +
  `<external-id>${account.id}</external-id></gen_info></add></customer>`;

const webspaceAdd =
  "<webspace><add><gen_setup><name>example.com</name><owner-id>7</owner-id><htype>vrt_hst</htype>" +
  `<ip_address>192.0.2.10</ip_address><external-id>${account.id}</external-id></gen_setup><hosting><vrt_hst>` +
  "<property><name>ftp_login</name><value>jo</value></property>" +
  "<property><name>ftp_password</name><value>s3cret&lt;&amp;&gt;</value></property>" +
  "<ip_address>192.0.2.10</ip_address></vrt_hst></hosting><plan-name>Default Domain</plan-name></add></webspace>";

const statusSet = (status: string) =>
  `<webspace><set><filter><id>12</id></filter><values><gen_setup><status>${status}</status></gen_setup></values>` +
  "</set></webspace>";

const resellerAdd = (plan: string) =>
  "<reseller><add><gen-info><cname>Jo &amp; Co</cname><pname>Jo &lt;Doe&gt;</pname><login>jo</login>" +
  "<passwd>s3cret&lt;&amp;&gt;</passwd><email>jo@example.org</email><country>BR</country><locale>pt-BR</locale>" +
  `<external-id>${account.id}</external-id></gen-info><plan-name>${plan}</plan-name></add></reseller>`;

const resellerSet = (filter: string, values: string) =>
  `<reseller><set><filter>${filter}</filter><values><gen-info>${values}</gen-info></values></set></reseller>`;

/** What Plesk tells of a subscription. */
const subscription = (id: string, info: string, ftpLogin: string, planGuid: string) =>
  done(
    `<id>${id}</id><data><gen_info>${info}</gen_info>` +
      `<hosting><vrt_hst><property><name>ftp_login</name><value>${ftpLogin}</value></property>` +
      "<property><name>php</name><value>true</value></property></vrt_hst></hosting>" +
      `<subscriptions><subscription><locked>false</locked><plan><plan-guid>${planGuid}</plan-guid></plan>` +
      "</subscription></subscriptions></data>",
  );

const limit = (name: string, value: string) => `<limit><name>${name}</name><value>${value}</value></limit>`;

layer(database())("Plesk", (it) => {
  it.effect("lets wsctl in with a name and a password, at the usual port of a server with a valid certificate", () =>
    Effect.gen(function* () {
      const gen = "<gen_info><server_name>p</server_name></gen_info>";
      const { driver, received } = yield* answering({
        body: `<packet><server><get>${done(gen)}</get></server></packet>`,
      });
      yield* driver.test(server);
      const [request] = yield* received;
      assert.strictEqual(request?.method, "POST");
      assert.strictEqual(request?.url.href, "https://panel.example.net:8443/enterprise/control/agent.php");
      assert.strictEqual(request?.headers["content-type"], "text/xml; charset=utf-8");
      assert.strictEqual(request?.body, `${start}<server><get><gen_info></gen_info></get></server>${end}`);
      assert.isTrue(request?.isVerified);
    }),
  );

  it.effect("lets wsctl in with a secret key alone", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* answering({ body: `<packet><server><get>${done()}</get></server></packet>` });
      yield* driver.test({ ...server, username: "" });
      const [request] = yield* received;
      assert.strictEqual(request?.headers["key"], "TOKEN123");
      assert.isUndefined(request?.headers["http_auth_login"]);
      assert.isUndefined(request?.headers["http_auth_passwd"]);
    }),
  );

  it.effect("finds it at another port, and with any certificate", () =>
    Effect.gen(function* () {
      const { driver, received } = yield* answering({ body: `<packet><server><get>${done()}</get></server></packet>` });
      yield* driver.test({ ...server, port: 443, verified: false });
      const [request] = yield* received;
      assert.strictEqual(request?.url.host, "panel.example.net");
      assert.strictEqual(request?.headers["http_auth_login"], "reseller");
      assert.strictEqual(request?.headers["http_auth_passwd"], "TOKEN123");
      assert.isFalse(request?.isVerified);
    }),
  );

  it.effect("says why it does not let wsctl in", () =>
    Effect.gen(function* () {
      const { driver } = yield* answering({
        body:
          '<?xml version="1.0"?><packet version="1.6.9.1"><system><status>error</status><errcode>1001</errcode>' +
          "<errtext>Authentication failed - wrong password.</errtext></system></packet>",
      });
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), {
        reason: "Refused",
        detail: "Authentication failed - wrong password. (error 1001)",
      });
    }),
  );

  it.effect.each([
    ["", "The answer makes no sense."],
    ["<packet>", "The answer makes no sense."],
    ["<html></html>", "The answer makes no sense."],
    ["<packet><server><get><result>so so</result></get></server></packet>", "The answer makes no sense."],
    ["<packet><server><get></get></server></packet>", "Plesk does not say what came of it."],
    [`<packet><server><get>${done()}${done()}</get></server></packet>`, "Plesk does not say what came of it."],
  ] as const)("is not understood when it answers %j", ([body, detail]) =>
    Effect.gen(function* () {
      const { driver } = yield* answering({ body });
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), { reason: "Unreachable", detail });
    }),
  );

  it.effect("signs staff in with a session of its user, for the address of whoever asks", () =>
    Effect.gen(function* () {
      const session = "<id>ede520d0fc93ae7aa0524076d631fba2</id>";
      const { driver, packets } = yield* answeringWith({ "server create_session": done(session) });
      const url = yield* driver.signIn?.(server, "198.51.100.7") ?? Effect.die("There is no sign-in.");
      assert.strictEqual(
        url.href,
        "https://panel.example.net:8443/enterprise/rsession_init.php?PLESKSESSID=ede520d0fc93ae7aa0524076d631fba2",
      );
      assert.deepStrictEqual(yield* packets, [
        "<server><create_session><login>reseller</login><data><user_ip>MTk4LjUxLjEwMC43</user_ip>" +
          "<source_server></source_server></data></create_session></server>",
      ]);

      const keyed = yield* answeringWith({
        "secret_key get_info": done(
          "<key_info><key>17</key><ip_address>192.0.2.1</ip_address><description/><login>admin</login></key_info>",
        ),
        "server create_session": done(session),
      });
      const keyAlone = { ...server, username: "" };
      yield* keyed.driver.signIn?.(keyAlone, "2001:db8::7") ?? Effect.die("There is no sign-in.");
      assert.deepStrictEqual(yield* keyed.packets, [
        "<secret_key><get_info><filter><key>TOKEN123</key></filter></get_info></secret_key>",
        "<server><create_session><login>admin</login><data><user_ip>MjAwMTpkYjg6Ojc=</user_ip>" +
          "<source_server></source_server></data></create_session></server>",
      ]);

      const unknown = yield* answeringWith({ "secret_key get_info": failed(1013, "Key is not found") });
      assert.deepStrictEqual(
        yield* failureOf(unknown.driver.signIn?.(keyAlone, "") ?? Effect.die("There is no sign-in.")),
        { reason: "Refused", detail: "Key is not found (error 1013)" },
      );
    }),
  );

  it.effect("may be out of order", () =>
    Effect.gen(function* () {
      const { driver } = yield* answering({ status: 502, body: "<html></html>" });
      assert.deepStrictEqual(yield* failureOf(driver.test(server)), {
        reason: "Unreachable",
        detail: "Plesk answered with status 502.",
      });
    }),
  );
});

layer(database())("An account of Plesk", (it) => {
  it.effect("is a customer with a subscription", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({
        "locale get": portuguese,
        "customer add": done("<id>7</id><guid>abc</guid>"),
        "webspace add": done("<id>12</id><guid>def</guid>"),
      });
      assert.deepStrictEqual(yield* panel.create(fresh), {
        username: "jo",
        data: { customerId: "7", webspaceId: "12" },
      });
      assert.deepStrictEqual(yield* packets, [
        "<locale><get><filter><id>pt-BR</id></filter></get></locale>",
        customerAdd,
        webspaceAdd,
      ]);
    }),
  );

  it.effect("has the address of its product and the plan that was chosen, and leaves out what is not known", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open(
        {
          "locale get": failed(1013, "Locale does not exist"),
          "customer add": done("<id>7</id>"),
          "webspace add": done("<id>12</id>"),
        },
        { ip: "192.0.2.21" },
      );
      yield* panel.create({
        ...fresh,
        owner: { ...account.owner, name: "", company: "", country: null },
        options: { plan: "Unlimited" },
      });
      const [, customer, webspace] = yield* packets;
      assert.strictEqual(
        customer,
        "<customer><add><gen_info><pname>jo</pname><login>jo</login><passwd>s3cret&lt;&amp;&gt;</passwd>" +
          `<email>jo@example.org</email><external-id>${account.id}</external-id></gen_info></add></customer>`,
      );
      assert.strictEqual(
        webspace,
        pipe(webspaceAdd, String.replaceAll("192.0.2.10", "192.0.2.21"), String.replace("Default Domain", "Unlimited")),
      );
    }),
  );

  it.effect("is found if it was created already and the answer got lost", () =>
    Effect.gen(function* () {
      const { operations, packets, panel } = yield* open({
        "locale get": portuguese,
        "customer add": nameIsTaken,
        "customer get": done("<filter-id>x</filter-id><id>7</id><data><gen_info><login>jo</login></gen_info></data>"),
        "webspace add": domainIsTaken,
        "webspace get": done("<id>12</id>"),
      });
      assert.deepStrictEqual(yield* panel.create(fresh), {
        username: "jo",
        data: { customerId: "7", webspaceId: "12" },
      });
      assert.deepStrictEqual(yield* operations, [
        "locale get",
        "customer add",
        "customer get",
        "webspace add",
        "webspace get",
      ]);
      assert.strictEqual(
        (yield* packets)[2],
        `<customer><get><filter><external-id>${account.id}</external-id></filter>` +
          "<dataset><gen_info></gen_info></dataset></get></customer>",
      );
      const left = { username: "jo", data: { customerId: "7", webspaceId: "12" } };
      assert.deepStrictEqual(yield* panel.earlier(fresh), Option.some(left));
    }),
  );

  it.effect("leaves a customer behind if its creation broke off before the subscription, or nothing", () =>
    Effect.gen(function* () {
      const earlier = Effect.fnUntraced(function* (customer: string) {
        const { panel } = yield* open({
          "customer get": customer,
          "webspace get": failed(1013, "Domain does not exist."),
        });
        return yield* panel.earlier(fresh);
      });
      const some = Option.some({ username: "jo", data: { customerId: "7" } });
      assert.deepStrictEqual(yield* earlier(done("<id>7</id>")), some);
      assert.deepStrictEqual(yield* earlier(failed(1013, "Client does not exist.")), Option.none());
    }),
  );

  it.effect.each([failed(1013, "client does not exist"), done(), ""])(
    "is not the one of someone else with the same name, when the search gives %j",
    (nothing) =>
      Effect.gen(function* () {
        const { operations, panel } = yield* open({
          "locale get": portuguese,
          "customer add": nameIsTaken,
          "customer get": nothing,
        });
        assert.deepStrictEqual(yield* failureOf(panel.create(fresh)), {
          reason: "Refused",
          detail: "User account with login name jo already exists. (error 1007)",
        });
        assert.deepStrictEqual(yield* operations, ["locale get", "customer add", "customer get"]);
      }),
  );

  it.effect("leaves no customer behind if the subscription is refused", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({
        "locale get": portuguese,
        "customer add": done("<id>8</id>"),
        "webspace add": domainIsTaken,
        "webspace get": "",
        "customer del": done("<filter-id>8</filter-id><id>8</id>"),
      });
      assert.deepStrictEqual(yield* failureOf(panel.create(fresh)), {
        reason: "Refused",
        detail: "Domain already exists. (error 1007)",
      });
      assert.strictEqual((yield* packets)[4], "<customer><del><filter><id>8</id></filter></del></customer>");
    }),
  );

  it.effect("keeps a customer whom this attempt did not add", () =>
    Effect.gen(function* () {
      const { operations, panel } = yield* open({
        "locale get": portuguese,
        "customer add": nameIsTaken,
        "customer get": done("<id>7</id>"),
        "webspace add": failed(1023, "Operation failed."),
        "webspace get": "",
      });
      yield* failureOf(panel.create(fresh));
      assert.notInclude(yield* operations, "customer del");
    }),
  );

  it.effect("stays half done for the next attempt if there is no answer", () =>
    Effect.gen(function* () {
      const { operations, panel } = yield* open({ "locale get": portuguese, "customer add": done("<id>7</id>") });
      assert.deepStrictEqual(yield* failureOf(panel.create(fresh)), {
        reason: "Unreachable",
        detail: "Plesk answered with status 500.",
      });
      assert.deepStrictEqual(yield* operations, ["locale get", "customer add", "webspace add"]);
    }),
  );

  it.effect("needs a domain and an address", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({}, { on: { ...server, ip: "" } });
      assert.deepStrictEqual(yield* failureOf(panel.create({ ...fresh, domain: null })), {
        reason: "Refused",
        detail: "A subscription needs a domain.",
      });
      assert.deepStrictEqual(yield* failureOf(panel.create(fresh)), {
        reason: "Refused",
        detail: "Neither the product nor the server has an IP address.",
      });
      assert.deepStrictEqual(yield* packets, []);
    }),
  );

  it.effect("lists all subscriptions with their customers, and tells those of resellers", () =>
    Effect.gen(function* () {
      const { driver, operations } = yield* answeringWith({
        "customer get":
          done(
            "<id>7</id><data><gen_info><cname>Jo &amp; Co</cname><pname>Jo Doe</pname><login>jo</login>" +
              "<email>jo@example.org</email><owner-login>admin</owner-login></gen_info></data>",
          ) +
          done(
            "<id>8</id><data><gen_info><cname></cname><pname>Bo</pname><login>bo</login>" +
              "<email>bo@example.org</email><owner-login>agency</owner-login></gen_info></data>",
          ),
        "webspace get":
          subscription(
            "12",
            "<cr_date>2023-10-12</cr_date><name>example.com</name><ascii-name>example.com</ascii-name>" +
              "<status>0</status><owner-id>7</owner-id><dns_ip_address>192.0.2.10</dns_ip_address>",
            "jo",
            "g1",
          ) +
          subscription(
            "13",
            "<cr_date>2024-02-29</cr_date><name>bücher.example</name><ascii-name>xn--bcher-kva.example</ascii-name>" +
              "<status>16</status><owner-id>8</owner-id><dns_ip_address>192.0.2.11</dns_ip_address>",
            "bo",
            "g3",
          ) +
          subscription(
            "14",
            "<cr_date>2022-01-01</cr_date><name>admin.example</name><status>4</status><owner-id>1</owner-id>" +
              "<owner-login>admin</owner-login>",
            "own",
            "g2",
          ),
        "service-plan get":
          done("<id>1</id><name>Default Domain</name><guid>g1</guid>") +
          done("<id>2</id><name>Agency</name><guid>g2</guid>"),
        "reseller get": failed(1006, "Permission denied."),
      });
      const listed = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.deepStrictEqual(Array.sort(yield* operations, String.Order), [
        "customer get",
        "reseller get",
        "service-plan get",
        "webspace get",
      ]);
      const none = { name: "", company: "", email: null, ip: "", reseller: null };
      assert.deepStrictEqual(listed, [
        {
          id: "12",
          username: "jo",
          domain: Domain.HostName.make("example.com"),
          name: "Jo Doe",
          company: "Jo & Co",
          email: Domain.Email.make("jo@example.org"),
          plan: "Default Domain",
          ip: "192.0.2.10",
          suspended: false,
          since: Domain.CalendarDate.make("2023-10-12"),
          reseller: null,
          data: { webspaceId: "12" },
        },
        {
          id: "13",
          username: "bo",
          domain: Domain.HostName.make("xn--bcher-kva.example"),
          name: "Bo",
          company: "",
          email: Domain.Email.make("bo@example.org"),
          // A plan of the reseller, which is none of the operator's.
          plan: "",
          ip: "192.0.2.11",
          suspended: true,
          since: Domain.CalendarDate.make("2024-02-29"),
          reseller: "agency",
          data: { webspaceId: "13" },
        },
        {
          ...none,
          id: "14",
          username: "own",
          domain: Domain.HostName.make("admin.example"),
          plan: "Agency",
          suspended: false,
          since: Domain.CalendarDate.make("2022-01-01"),
          data: { webspaceId: "14" },
        },
      ]);
    }),
  );

  it.effect("lists nothing of a server without subscriptions", () =>
    Effect.gen(function* () {
      const { driver } = yield* answeringWith({
        "customer get": done(),
        "webspace get": failed(1013, "Object not found."),
        "service-plan get": done(),
        "reseller get": done(),
      });
      assert.deepStrictEqual(yield* driver.accounts?.(server) ?? Effect.die("There is no list."), []);
    }),
  );

  it.effect("is suspended and unsuspended with its subscription", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({ "webspace set": done("<filter-id>12</filter-id><id>12</id>") });
      yield* panel.suspend(account, "overdue");
      yield* panel.unsuspend(account);
      assert.deepStrictEqual(yield* packets, [statusSet("16"), statusSet("0")]);
    }),
  );

  const lookup =
    "<webspace><get><filter><name>example.com</name></filter><dataset><hosting></hosting></dataset></get></webspace>";

  it.effect("is known by its domain and its user if wsctl did not create it", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({
        "webspace get": subscription("12", "", "jo", "g1"),
        "webspace del": done("<id>12</id>"),
      });
      yield* panel.terminate(fresh);
      assert.deepStrictEqual(yield* failureOf(panel.terminate({ ...fresh, domain: null })), {
        reason: "Refused",
        detail: "The service has neither a subscription nor a domain.",
      });
      assert.deepStrictEqual(yield* packets, [lookup, "<webspace><del><filter><id>12</id></filter></del></webspace>"]);
    }),
  );

  it.effect.each([subscription("12", "", "bo", "g1"), failed(1013, "Object not found.")])(
    "is not that of someone else with the same domain, when the search gives %j",
    (found) =>
      Effect.gen(function* () {
        const { packets, panel } = yield* open({ "webspace get": found });
        yield* panel.terminate(fresh);
        assert.deepStrictEqual(yield* failureOf(panel.suspend(fresh, "")), {
          reason: "Refused",
          detail: "Plesk has no subscription of the user jo with the domain.",
        });
        assert.deepStrictEqual(yield* packets, [lookup, lookup]);
      }),
  );

  it.effect.each([
    [done("<id>12</id>"), done("<id>7</id>")],
    [failed(1013, "Domain does not exist"), failed(1013, "Client does not exist")],
    ["", ""],
  ] as const)("is deleted with its customer, also if one or both are gone", ([webspace, customer]) =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({ "webspace del": webspace, "customer del": customer });
      yield* panel.terminate(account);
      assert.deepStrictEqual(yield* packets, [
        "<webspace><del><filter><id>12</id></filter></del></webspace>",
        "<customer><del><filter><id>7</id></filter></del></customer>",
      ]);
    }),
  );

  it.effect("stays if Plesk refuses to delete it", () =>
    Effect.gen(function* () {
      const { operations, panel } = yield* open({ "webspace del": failed(1006, "Permission denied.") });
      assert.deepStrictEqual(yield* failureOf(panel.terminate(account)), {
        reason: "Refused",
        detail: "Permission denied. (error 1006)",
      });
      assert.deepStrictEqual(yield* operations, ["webspace del"]);
    }),
  );

  it.effect("changes to the plan that was chosen", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({
        "service-plan get": done("<id>3</id><name>Unlimited</name><guid>5c1f-guid</guid>"),
        "webspace switch-subscription": done("<id>12</id>"),
      });
      yield* panel.change({ ...account, options: { plan: "Unlimited" } });
      assert.deepStrictEqual(yield* packets, [
        "<service-plan><get><filter><name>Unlimited</name></filter></get></service-plan>",
        "<webspace><switch-subscription><filter><id>12</id></filter><plan-guid>5c1f-guid</plan-guid>" +
          "</switch-subscription></webspace>",
      ]);
    }),
  );

  it.effect("has the add-on plans that its options name, and no others", () =>
    Effect.gen(function* () {
      const { operations, packets, panel } = yield* open({
        "service-plan get": done("<id>3</id><name>Unlimited</name><guid>main</guid>"),
        "webspace switch-subscription": done("<id>12</id>"),
        "service-plan-addon get":
          done("<id>20</id><name>Extra disk</name><guid>disk</guid>") +
          done("<id>21</id><name>Old backup</name><guid>backup</guid>"),
        "webspace get": done(
          "<id>12</id><data><subscriptions>" +
            "<subscription><locked>false</locked><synchronized>true</synchronized><plan><plan-guid>main</plan-guid></plan></subscription>" +
            "<subscription><locked>false</locked><synchronized>true</synchronized><plan><plan-guid>backup</plan-guid></plan></subscription>" +
            "</subscriptions></data>",
        ),
        "webspace add-subscription": done(),
        "webspace remove-subscription": done(),
      });
      yield* panel.change({ ...account, options: { plan: "Unlimited", addon1: "Extra disk", addon2: "" } });
      assert.deepStrictEqual(yield* operations, [
        "service-plan get",
        "webspace switch-subscription",
        "service-plan-addon get",
        "webspace get",
        "webspace add-subscription",
        "webspace remove-subscription",
      ]);
      const changed = Array.takeRight(yield* packets, 2);
      assert.deepStrictEqual(changed, [
        "<webspace><add-subscription><filter><id>12</id></filter><plan-guid>disk</plan-guid></add-subscription></webspace>",
        "<webspace><remove-subscription><filter><id>12</id></filter><plan-guid>backup</plan-guid></remove-subscription></webspace>",
      ]);
    }),
  );

  it.effect("refuses an add-on plan that Plesk does not have", () =>
    Effect.gen(function* () {
      const { panel } = yield* open({
        "service-plan get": done("<id>3</id><name>Unlimited</name><guid>main</guid>"),
        "webspace switch-subscription": done("<id>12</id>"),
        "service-plan-addon get": done("<id>20</id><name>Extra disk</name><guid>disk</guid>"),
      });
      assert.deepStrictEqual(yield* failureOf(panel.change({ ...account, options: { addon: "Unknown" } })), {
        reason: "Refused",
        detail: "Plesk has no add-on plan Unknown.",
      });
    }),
  );

  it.effect("keeps its plan if the new one does not exist", () =>
    Effect.gen(function* () {
      const { operations, panel } = yield* open({ "service-plan get": failed(1013, "Service plan does not exist") });
      assert.deepStrictEqual(yield* failureOf(panel.change(account)), {
        reason: "Refused",
        detail: "Service plan does not exist (error 1013)",
      });
      assert.deepStrictEqual(yield* operations, ["service-plan get"]);
    }),
  );

  it.effect("has one password for its files and for Plesk", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({
        "webspace set": done("<id>12</id>"),
        "customer set": done("<id>7</id>"),
      });
      yield* givePassword(panel, account);
      assert.deepStrictEqual(yield* packets, [
        "<webspace><set><filter><id>12</id></filter><values><hosting><vrt_hst><property><name>ftp_password</name>" +
          "<value>s3cret&lt;&amp;&gt;</value></property></vrt_hst></hosting></values></set></webspace>",
        "<customer><set><filter><id>7</id></filter><values><gen_info><passwd>s3cret&lt;&amp;&gt;</passwd></gen_info>" +
          "</values></set></customer>",
      ]);
    }),
  );

  it.effect("cannot have a password that XML cannot hold", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({});
      assert.deepStrictEqual(yield* failureOf(givePassword(panel, { ...account, password: Redacted.make("a\0b") })), {
        reason: "Refused",
        detail: "The account has characters that Plesk cannot be told.",
      });
      assert.deepStrictEqual(yield* packets, []);
    }),
  );
});

layer(database())("A reseller at Plesk", (it) => {
  it("has no address of the product", () => {
    const isRight = Schema.is(plesk.settings);
    const product = { plan: "Agency", ip: "192.0.2.20" };
    assert.isTrue(isRight({ ...product, reseller: false }));
    assert.isTrue(isRight({ ...product, ip: "", reseller: true }));
    assert.isFalse(isRight({ ...product, reseller: true }));
  });

  const agency: Panel.Account = { ...account, data: { resellerId: "3" } };
  const added = done("<id>3</id><guid>f3cb0163-8fc2-4192-9921-98abd25d9cc2</guid>");
  const changed = done("<filter-id>3</filter-id><id>3</id>");

  it.effect("is made with the reseller plan of the product, or the one that was chosen, without a website", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open(
        { "locale get": portuguese, "reseller add": added },
        { on: { ...server, ip: "" }, reseller: true },
      );
      assert.deepStrictEqual(yield* panel.create({ ...fresh, domain: null }), {
        username: "jo",
        data: { resellerId: "3" },
      });
      yield* panel.create({ ...fresh, options: { plan: "Agency Pro" } });
      assert.deepStrictEqual(Array.filter(yield* packets, String.startsWith("<reseller>")), [
        resellerAdd("Agency"),
        resellerAdd("Agency Pro"),
      ]);
    }),
  );

  it.effect("is found if it was made already and the answer got lost, but not someone else of the same name", () =>
    Effect.gen(function* () {
      const create = Effect.fnUntraced(function* (found: string) {
        const { packets, panel } = yield* open(
          { "locale get": portuguese, "reseller add": nameIsTaken, "reseller get": found },
          { reseller: true },
        );
        const made = yield* panel.create(fresh);
        assert.deepStrictEqual(
          Array.last(yield* packets),
          Option.some(
            `<reseller><get><filter><external-id>${account.id}</external-id></filter>` +
              "<dataset><gen-info></gen-info></dataset></get></reseller>",
          ),
        );
        assert.deepStrictEqual(yield* panel.earlier(fresh), Option.some(made));
        return made;
      });
      const own = done("<filter-id>s</filter-id><id>3</id><data><gen-info><login>jo</login></gen-info></data>");
      assert.deepStrictEqual(yield* create(own), { username: "jo", data: { resellerId: "3" } });
      assert.deepStrictEqual(yield* failureOf(create(failed(1013, "Reseller does not exist."))), {
        reason: "Refused",
        detail: "User account with login name jo already exists. (error 1007)",
      });
    }),
  );

  it.effect("gets no add-on plans, and is not made or changed if its options name one", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({}, { reseller: true });
      const unsupported = {
        reason: "Unsupported",
        detail: "Plesk gives add-on plans only to the subscriptions of websites.",
      };
      assert.deepStrictEqual(yield* failureOf(panel.create({ ...fresh, options: { addonMail: "Mail" } })), unsupported);
      assert.deepStrictEqual(
        yield* failureOf(panel.change({ ...agency, options: { addonMail: "Mail" } })),
        unsupported,
      );
      assert.deepStrictEqual(yield* packets, []);
      const none = yield* open({ "locale get": portuguese, "reseller add": added }, { reseller: true });
      yield* none.panel.create({ ...fresh, options: { addonMail: "" } });
    }),
  );

  it.effect("is suspended and unsuspended", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({ "reseller set": changed }, { reseller: true });
      yield* panel.suspend(agency, "overdue");
      yield* panel.unsuspend(agency);
      assert.deepStrictEqual(yield* packets, [
        resellerSet("<id>3</id>", "<status>16</status>"),
        resellerSet("<id>3</id>", "<status>0</status>"),
      ]);
    }),
  );

  it.effect("is deleted, also if it is gone, but stays if Plesk refuses", () =>
    Effect.gen(function* () {
      const del = "<reseller><del><filter><id>3</id></filter></del></reseller>";
      const { packets, panel } = yield* open({ "reseller del": changed }, { reseller: true });
      yield* panel.terminate(agency);
      assert.deepStrictEqual(yield* packets, [del]);
      const gone = yield* open({ "reseller del": failed(1013, "Reseller does not exist.") }, { reseller: true });
      yield* gone.panel.terminate(agency);
      const kept = yield* open({ "reseller del": failed(1006, "Permission denied.") }, { reseller: true });
      assert.deepStrictEqual(yield* failureOf(kept.panel.terminate(agency)), {
        reason: "Refused",
        detail: "Permission denied. (error 1006)",
      });
    }),
  );

  it.effect("is known by its login if wsctl did not make it", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({ "reseller del": changed, "reseller set": changed }, { reseller: true });
      yield* givePassword(panel, fresh);
      yield* panel.terminate(fresh);
      assert.deepStrictEqual(yield* packets, [
        resellerSet("<login>jo</login>", "<passwd>s3cret&lt;&amp;&gt;</passwd>"),
        "<reseller><del><filter><login>jo</login></filter></del></reseller>",
      ]);
    }),
  );

  it.effect("changes to the reseller plan that was chosen, and keeps its plan if that does not exist", () =>
    Effect.gen(function* () {
      const plan = done(
        "<id>2</id><name>Agency Pro</name><guid>757092e2-b58d-4cb8-9962-04239c73fec5</guid><external-id/>",
      );
      const { packets, panel } = yield* open(
        { "reseller-plan get": plan, "reseller switch-subscription": changed },
        { reseller: true },
      );
      yield* panel.change({ ...agency, options: { plan: "Agency Pro" } });
      assert.deepStrictEqual(yield* packets, [
        "<reseller-plan><get><filter><name>Agency Pro</name></filter></get></reseller-plan>",
        "<reseller><switch-subscription><filter><id>3</id></filter>" +
          "<plan-guid>757092e2-b58d-4cb8-9962-04239c73fec5</plan-guid></switch-subscription></reseller>",
      ]);
      const missing = yield* open(
        { "reseller-plan get": failed(1013, "There is no such a service plan") },
        { reseller: true },
      );
      assert.strictEqual((yield* failureOf(missing.panel.change(agency))).reason, "Refused");
      assert.deepStrictEqual(yield* missing.operations, ["reseller-plan get"]);
    }),
  );

  it.effect("gets a new password", () =>
    Effect.gen(function* () {
      const { packets, panel } = yield* open({ "reseller set": changed }, { reseller: true });
      yield* givePassword(panel, agency);
      assert.deepStrictEqual(yield* packets, [resellerSet("<id>3</id>", "<passwd>s3cret&lt;&amp;&gt;</passwd>")]);
    }),
  );

  it.effect("is listed without its plan, but not the reseller that wsctl signs in as", () =>
    Effect.gen(function* () {
      const reseller = (id: string, info: string) => done(`<id>${id}</id><data><gen-info>${info}</gen-info></data>`);
      const { driver, packets } = yield* answeringWith({
        "customer get": done(),
        "webspace get": failed(1013, "Object not found."),
        "service-plan get": done(),
        "reseller get":
          reseller(
            "3",
            "<cr-date>2024-05-01</cr-date><cname>Jo &amp; Co</cname><pname>Jo Doe</pname><login>jo</login>" +
              "<status>0</status><email>jo@example.org</email>",
          ) +
          reseller(
            "4",
            "<cr-date>2025-01-31</cr-date><cname></cname><pname>Studio</pname><login>studio</login>" +
              "<status>16</status><email></email>",
          ) +
          reseller("5", "<cname></cname><pname>Us</pname><login>reseller</login><status>0</status>"),
      });
      const listed = yield* driver.accounts?.(server) ?? Effect.die("There is no list.");
      assert.include(
        yield* packets,
        "<reseller><get><filter><all></all></filter><dataset><gen-info></gen-info></dataset></get></reseller>",
      );
      const none = { domain: null, plan: "", ip: "", reseller: null };
      assert.deepStrictEqual(listed, [
        {
          ...none,
          id: "reseller-3",
          username: "jo",
          name: "Jo Doe",
          company: "Jo & Co",
          email: Domain.Email.make("jo@example.org"),
          suspended: false,
          since: Domain.CalendarDate.make("2024-05-01"),
          data: { resellerId: "3" },
        },
        {
          ...none,
          id: "reseller-4",
          username: "studio",
          name: "Studio",
          company: "",
          email: null,
          suspended: true,
          since: Domain.CalendarDate.make("2025-01-31"),
          data: { resellerId: "4" },
        },
      ]);
    }),
  );

  it.effect("tells its service plans, whose sizes are in bytes and where -1 is no limit", () =>
    Effect.gen(function* () {
      const { driver, packets } = yield* answeringWith({
        "service-plan get":
          done(
            `<id>11</id><name>Basic</name><guid>dea4315c</guid><external-id/><limits><overuse>notify</overuse>${limit("disk_space", "10737418240")}${limit("max_traffic", "-1")}${limit("max_site", "1")}${limit("max_box", "5")}${limit("max_db", "0")}</limits>`,
          ) + done("<id>12</id><name>Plain</name><guid>0b7a</guid>"),
      });
      const packages = yield* driver.packages?.(server) ?? Effect.die("There are no packages.");
      assert.deepStrictEqual(yield* packets, ["<service-plan><get><filter></filter></get></service-plan>"]);
      assert.deepStrictEqual(packages, [
        { name: "Basic", limits: { disk: 10240, traffic: null, websites: 1, mailboxes: 5, databases: 0 } },
        {
          name: "Plain",
          limits: {
            disk: undefined,
            traffic: undefined,
            websites: undefined,
            mailboxes: undefined,
            databases: undefined,
          },
        },
      ]);
    }),
  );
});
