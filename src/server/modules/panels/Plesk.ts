/**
 * Plesk, through its XML API. An account is a customer of its own with one
 * subscription, which the API calls a webspace. Both carry the ID of the
 * service as their external ID, by which they are found again.
 *
 * Plesk checks requests against a schema in which the order of the elements
 * counts, so they are written here in that order.
 */
import { Array, Effect, Option, pipe, Predicate, Record, Redacted, Schema, Stream, String } from "effect";
import { Xml } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

import type { ServiceId } from "#domain/Ids";
import type { Language } from "#domain/Language";

import { type Answer, exchange, Http, isSuccess } from "../Http.ts";
import { type ModuleError, refused, unreachable } from "../ModuleError.ts";
import { type Account, define, type PanelDriver, type Server } from "../Panel.ts";
import { endpoint } from "./Endpoint.ts";

const usualPort = 8443;

const locales: Readonly<Record<Language, string>> = {
  en: "en-US",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  ja: "ja-JP",
  de: "de-DE",
  fr: "fr-FR",
  "pt-BR": "pt-BR",
};

const active = "0";
const disabledByAdministrator = "16";

const doesNotExist = "1013";

const Done = Schema.Struct({
  status: Schema.Literal("ok"),
  id: Schema.optionalKey(Schema.NonEmptyString),
  guid: Schema.optionalKey(Schema.NonEmptyString),
  info: Schema.optionalKey(Schema.Struct({ enabled: Schema.String })),
});

const Failed = Schema.Struct({
  status: Schema.Literal("error"),
  errcode: Schema.String,
  errtext: Schema.String,
});

const Outcomes = Schema.Array(Schema.Union([Done, Failed]));

const element = (name: string, ...children: Xml.Element["children"]): Xml.Element => ({
  name,
  attributes: {},
  children,
});

/** An element for each text that is not empty. */
const texts = (values: Readonly<Record<string, string>>): ReadonlyArray<Xml.Element> =>
  pipe(
    Record.toEntries(values),
    Array.filter(([, text]) => String.isNonEmpty(text)),
    Array.map(([name, text]) => element(name, text)),
  );

const property = (name: string, value: string): Xml.Element => element("property", ...texts({ name, value }));

/** What an operation is done to. A filter without a rule would mean everything on the server. */
const having = (rule: "external-id" | "id" | "name", value: string): Xml.Element =>
  element("filter", element(rule, value));

const write = (packet: Xml.Element): Effect.Effect<string, ModuleError> =>
  Stream.make<ReadonlyArray<Xml.Event>>(
    { _tag: "Declaration", version: "1.0", encoding: "UTF-8" },
    ...Xml.toEvents(packet),
  ).pipe(
    Stream.pipeThroughChannel(Xml.encodeString()),
    Stream.mkString,
    Effect.catchTag("XmlError", () => refused("The account has characters that Plesk cannot be told.")),
  );

const elementsIn = ({ children }: Xml.Element): ReadonlyArray<Xml.Element> =>
  Array.filter(children, (child): child is Xml.Element => !Predicate.isString(child));

/** The text of an element, or its elements by their names. */
const contentOf = (parent: Xml.Element): Schema.Json => {
  const elements = elementsIn(parent);
  return Array.isReadonlyArrayNonEmpty(elements)
    ? Record.fromEntries(Array.map(elements, (child) => [child.name, contentOf(child)]))
    : String.trim(Array.join(Array.filter(parent.children, Predicate.isString), ""));
};

/** The outcomes in a packet. What is wrong with the request as a whole is said in `system`. */
const outcomesIn = (packet: Xml.Element): ReadonlyArray<Xml.Element> =>
  Array.flatMap(elementsIn(packet), (operator) =>
    operator.name === "system"
      ? [operator]
      : Array.filter(Array.flatMap(elementsIn(operator), elementsIn), ({ name }) => name === "result"),
  );

const read = ({ text }: Answer): Effect.Effect<typeof Outcomes.Type, ModuleError> =>
  Stream.make(text).pipe(
    Stream.pipeThroughChannel(Xml.decodeString()),
    Stream.pipeThroughChannel(Xml.elements(["packet"])),
    Stream.runHead,
    Effect.flatMap(Effect.fromOption),
    Effect.flatMap((packet) => Schema.decodeUnknownEffect(Outcomes)(Array.map(outcomesIn(packet), contentOf))),
    Effect.catch(() => unreachable("The answer makes no sense.")),
  );

const explain = ({ errcode, errtext }: typeof Failed.Type) => refused(`${errtext} (error ${errcode})`);

const connect = (http: Http["Service"], server: Server) => {
  const { base, client } = endpoint(http, server, usualPort);
  const secret = Redacted.value(server.secret);
  const credentials =
    server.username === "" ? { KEY: secret } : { HTTP_AUTH_LOGIN: server.username, HTTP_AUTH_PASSWD: secret };

  /** Does something, and tells what came of it for each thing it was done to. */
  const run = Effect.fn("Plesk.run")(function* (operator: string, operation: Xml.Element) {
    const packet = yield* write(element("packet", element(operator, operation)));
    const answer = yield* exchange(
      client,
      HttpClientRequest.post(`${base}/enterprise/control/agent.php`).pipe(
        HttpClientRequest.setHeaders(credentials),
        HttpClientRequest.bodyText(packet, "text/xml; charset=utf-8"),
      ),
    );
    return isSuccess(answer) ? yield* read(answer) : yield* unreachable(`Plesk answered with status ${answer.status}.`);
  });

  /** Does something to a single thing. */
  const one = Effect.fn("Plesk.one")(function* (operator: string, operation: Xml.Element) {
    const [outcome, ...others] = yield* run(operator, operation);
    if (outcome === undefined || others.length > 0) return yield* unreachable("Plesk does not say what came of it.");
    return outcome.status === "ok" ? outcome : yield* explain(outcome);
  });

  const find = (operator: string, service: ServiceId) =>
    run(operator, element("get", having("external-id", service), element("dataset", element("gen_info")))).pipe(
      Effect.map(
        Array.findFirst((outcome) => Option.fromUndefinedOr(outcome.status === "ok" ? outcome.id : undefined)),
      ),
    );

  /**
   * Adds something for a service and tells its ID. If Plesk refuses, an
   * earlier attempt may have added it already, whose answer got lost.
   */
  const add = (operator: string, operation: Xml.Element, service: ServiceId) =>
    one(operator, operation).pipe(
      Effect.flatMap(({ id }) =>
        id === undefined ? unreachable("Plesk does not say which ID it gave.") : Effect.succeed({ id, isNew: true }),
      ),
      Effect.catchIf(
        ({ reason }) => reason === "Refused",
        (refusal) =>
          Effect.flatMap(
            find(operator, service),
            Option.match({
              onNone: () => Effect.fail(refusal),
              onSome: (id) => Effect.succeed({ id, isNew: false }),
            }),
          ),
      ),
    );

  /** Deletes something, unless it does not exist any more. */
  const remove = (operator: string, filter: Xml.Element) =>
    Effect.flatMap(
      run(operator, element("del", filter)),
      Effect.forEach(
        (outcome) => (outcome.status === "ok" || outcome.errcode === doesNotExist ? Effect.void : explain(outcome)),
        { discard: true },
      ),
    );

  /** The name of a language, or nothing if the administrator of Plesk does not offer it. */
  const localeOf = (language: Language) =>
    Effect.map(run("locale", element("get", having("id", locales[language]))), (outcomes) =>
      Array.some(outcomes, (outcome) => outcome.status === "ok" && outcome.info?.enabled === "true")
        ? locales[language]
        : "",
    );

  return { add, localeOf, one, remove };
};

/** The subscription of a service. One that whm did not create is known by its domain. */
const webspaceOf = ({ data: { webspaceId }, domain }: Account): Effect.Effect<Xml.Element, ModuleError> => {
  if (webspaceId !== undefined) return Effect.succeed(having("id", webspaceId));
  return domain === null
    ? refused("The service has neither a subscription nor a domain.")
    : Effect.succeed(having("name", domain));
};

/**
 * The customer that was created for a service, if whm did that. Any other
 * customer may have more than this one subscription, and is left alone.
 */
const customerOf = ({ data: { customerId } }: Account): ReadonlyArray<Xml.Element> =>
  customerId === undefined ? [] : [having("id", customerId)];

export const plesk: Effect.Effect<PanelDriver, never, Http> = Effect.map(Http, (http) =>
  define("plesk", {
    // The name is also that of a user of the system.
    usernameLength: 16,
    test: (server) => Effect.asVoid(connect(http, server).one("server", element("get", element("gen_info")))),
    open: (server, settings) => {
      const { add, localeOf, one, remove } = connect(http, server);
      const ip = settings.ip || server.ip;
      const planOf = ({ options }: Account): string => options["plan"] || settings.plan;

      const change = Effect.fn("Plesk.change")(function* (account: Account, ...values: ReadonlyArray<Xml.Element>) {
        yield* one("webspace", element("set", yield* webspaceOf(account), element("values", ...values)));
      });
      const setStatus = (account: Account, status: string) =>
        change(account, element("gen_setup", ...texts({ status })));

      return {
        create: Effect.fn("Plesk.create")(function* (account) {
          const { domain, id, owner, username } = account;
          if (domain === null) return yield* refused("A subscription needs a domain.");
          if (ip === "") return yield* refused("Neither the product nor the server has an IP address.");
          const password = Redacted.value(account.password);
          const customer = yield* add(
            "customer",
            element(
              "add",
              element(
                "gen_info",
                ...texts({
                  cname: owner.company,
                  pname: owner.name || username,
                  login: username,
                  passwd: password,
                  email: owner.email,
                  country: owner.country ?? "",
                  locale: yield* localeOf(owner.language),
                  "external-id": id,
                }),
              ),
            ),
            id,
          );
          const webspace = yield* add(
            "webspace",
            element(
              "add",
              element(
                "gen_setup",
                ...texts({
                  name: domain,
                  "owner-id": customer.id,
                  htype: "vrt_hst",
                  ip_address: ip,
                  "external-id": id,
                }),
              ),
              element(
                "hosting",
                element(
                  "vrt_hst",
                  property("ftp_login", username),
                  property("ftp_password", password),
                  element("ip_address", ip),
                ),
              ),
              element("plan-name", planOf(account)),
            ),
            id,
          ).pipe(
            // A customer without a subscription is of no use. Should it stay
            // nevertheless, the next attempt takes it.
            Effect.tapError(({ reason }) =>
              reason === "Refused" && customer.isNew
                ? Effect.ignore(remove("customer", having("id", customer.id)))
                : Effect.void,
            ),
          );
          return { username, data: { customerId: customer.id, webspaceId: webspace.id } };
        }),
        // There is no place for the reason.
        suspend: (account) => setStatus(account, disabledByAdministrator),
        unsuspend: (account) => setStatus(account, active),
        terminate: Effect.fn("Plesk.terminate")(function* (account) {
          yield* remove("webspace", yield* webspaceOf(account));
          yield* Effect.forEach(customerOf(account), (customer) => remove("customer", customer), { discard: true });
        }),
        change: Effect.fn("Plesk.changePlan")(function* (account) {
          const webspace = yield* webspaceOf(account);
          const { guid } = yield* one("service-plan", element("get", having("name", planOf(account))));
          yield* guid === undefined
            ? unreachable("Plesk does not say which plan it is.")
            : one("webspace", element("switch-subscription", webspace, element("plan-guid", guid)));
        }),
        setPassword: Effect.fn("Plesk.setPassword")(function* (account) {
          const password = Redacted.value(account.password);
          yield* change(account, element("hosting", element("vrt_hst", property("ftp_password", password))));
          yield* Effect.forEach(
            customerOf(account),
            (customer) =>
              one(
                "customer",
                element("set", customer, element("values", element("gen_info", element("passwd", password)))),
              ),
            { discard: true },
          );
        }),
      };
    },
  }),
);
