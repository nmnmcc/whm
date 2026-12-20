/**
 * NameSilo. Each operation has an address of its own and is asked for by GET
 * only, with the key among the parameters. Answers are in JSON that is made of
 * XML, so where there can be several of a thing, one may come alone instead of
 * in a list.
 */
import {
  Array,
  Effect,
  HashSet,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Redacted,
  Schema,
  String,
  Struct,
} from "effect";
import { Base64 } from "effect/encoding";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import type { Information } from "#domain/Domains";
import type { RegistrarSettings } from "#domain/Modules";
import { HostName } from "#domain/Text";

import { exchange, Http, json } from "../Http.ts";
import { refused, unreachable } from "../ModuleError.ts";
import { define, type RegistrarDriver, type Registration } from "../Registrar.ts";
import { contactOf, didNotCome, findOrAwait, isRenewed, onItsWay, orderOnce } from "./Common.ts";

/** How many names may be checked at once. */
const mostNames = 200;

/**
 * Success; success with the nameservers or with the contact of the account,
 * because ours were not accepted; and nothing to do, because the domain was
 * locked or unlocked already.
 */
const done = HashSet.make(300, 301, 302, 252, 253);
/** The registry does not answer, NameSilo has an error, or still works on an earlier request. */
const passing = HashSet.make(115, 201, 400);

const Numeric = Schema.Union([Schema.Finite, Schema.FiniteFromString]);

const severalOf = <S extends Schema.Constraint>(item: S) =>
  Schema.optionalKey(Schema.Union([Schema.Array(item), item]));

const Outcome = Schema.Struct({ reply: Schema.Struct({ code: Numeric, detail: Schema.String }) });

const Available = Schema.Struct({
  reply: Schema.Struct({ available: severalOf(Schema.Struct({ domain: HostName, premium: Numeric })) }),
});

const Details = Schema.Struct({
  reply: Schema.Struct({
    expires: CalendarDate,
    status: Schema.String,
    locked: Schema.String,
    nameservers: severalOf(Schema.Struct({ nameserver: HostName, position: Numeric })),
  }),
});

const TransferStatus = Schema.Struct({
  reply: Schema.Struct({ status: Schema.String, message: Schema.optionalKey(Schema.String) }),
});

/** NameSilo has many words for how a transfer stands. These are in those for one that came to nothing. */
const failed = /reject|fail|cancel|timed? out|elsewhere/i;

type Parameters = Readonly<Record<string, UrlParams.Coercible>>;

const oneOrZero = (answer: boolean): number => (answer ? 1 : 0);

/** The nameservers as `ns1`, `ns2` and so on. */
const numbered = (nameservers: ReadonlyArray<HostName>): Parameters =>
  Record.fromEntries(Array.map(nameservers, (host, index) => [`ns${index + 1}`, host]));

/** What registrations and transfers have in common. NameSilo ignores a contact that lacks any field it demands. */
const ordered = ({ idProtection, name, nameservers, registrant }: Registration): Parameters => {
  const contact = contactOf(registrant);
  const fields = {
    fn: contact.givenName,
    ln: contact.familyName,
    cp: contact.organization,
    ad: contact.street,
    ad2: contact.streetMore,
    cy: contact.city,
    st: contact.state,
    zp: contact.postcode,
    ct: contact.country,
    em: contact.email,
    ph: contact.phone,
  };
  return {
    domain: name,
    private: oneOrZero(idProtection),
    // Renewals are ordered by whm.
    auto_renew: 0,
    ...numbered(nameservers),
    ...Record.filter(fields, String.isNonEmpty),
  };
};

const connect = (http: Http["Service"], settings: RegistrarSettings<"namesilo">) => {
  const host = settings.sandbox ? "ote.namesilo.com" : "www.namesilo.com";

  const run = Effect.fn("NameSilo.run")(function* (operation: string, parameters: Parameters) {
    const answer = yield* exchange(
      http.verifying,
      HttpClientRequest.get(`https://${host}/api/${operation}`, {
        urlParams: { version: 1, type: "json", key: settings.apiKey, ...parameters },
      }),
    );
    const {
      reply: { code, detail },
    } = yield* json(Outcome)(answer);
    if (HashSet.has(done, code)) return answer;
    const told = `${detail} (${code})`;
    return yield* HashSet.has(passing, code) ? unreachable(told) : refused(told);
  });

  const details = (domain: HostName) =>
    Effect.flatMap(run("getDomainInfo", { domain }), json(Details)).pipe(
      Effect.map(
        ({ reply: { expires, locked, nameservers = [], status } }) =>
          ({
            status: String.startsWith("expired")(String.toLowerCase(status)) ? "expired" : "active",
            expiresOn: expires,
            nameservers: pipe(
              Array.ensure(nameservers),
              Array.sortWith(({ position }) => position, Order.Number),
              Array.map(Struct.get("nameserver")),
            ),
            isLocked: locked === "Yes" ? true : locked === "No" ? false : null,
          }) satisfies Information,
      ),
    );

  /** How the latest transfer to the account stands, unless it has brought the domain. */
  const transferOf = (domain: HostName) =>
    Effect.flatMap(run("checkTransferStatus", { domain }), json(TransferStatus)).pipe(
      Effect.map(({ reply: { message = "", status } }) =>
        /complete/i.test(status)
          ? Option.none()
          : Option.some(failed.test(status) ? didNotCome(message || status) : onItsWay),
      ),
    );

  const find = (name: HostName) => findOrAwait(details(name), transferOf(name));

  /** Orders a domain. That it got another contact than ours, for example, must not go unnoticed. */
  const order = (operation: string, registration: Registration, own: Parameters) =>
    orderOnce(
      find(registration.name),
      Effect.flatMap(run(operation, { ...ordered(registration), ...own }), json(Outcome)).pipe(
        Effect.flatMap(({ reply: { code, detail } }) =>
          code === 300 ? Effect.void : Effect.logWarning(`NameSilo: ${registration.name}: ${detail}`),
        ),
      ),
    );

  return { run, details, find, order };
};

export const namesilo: Effect.Effect<RegistrarDriver, never, Http> = Effect.map(Http, (http) =>
  define("namesilo", (settings) => {
    const { details, find, order, run } = connect(http, settings);
    return {
      check: Effect.fn("NameSilo.check")(function* (names) {
        const answers = yield* Effect.forEach(Array.chunksOf(names, mostNames), (some) =>
          Effect.flatMap(run("checkRegisterAvailability", { domains: Array.join(some, ",") }), json(Available)),
        );
        // The names that are taken or make no sense come in other lists.
        const available = Array.flatMap(answers, ({ reply }) => Array.ensure(reply.available ?? []));
        return Array.map(names, (name) => {
          const found = Array.findFirst(available, ({ domain }) => domain === name);
          return {
            name,
            isAvailable: Option.isSome(found),
            isPremium: Option.exists(found, ({ premium }) => premium === 1),
          };
        });
      }),
      register: (registration) => order("registerDomain", registration, { years: registration.years }),
      // A transfer gives one year, whatever was ordered.
      transfer: ({ authCode, ...registration }) =>
        order("transferDomain", registration, {
          // Codes have signs that NameSilo would take for HTML.
          auth: Predicate.isNull(authCode)
            ? undefined
            : Redacted.make(`base64:${Base64.encode(Redacted.value(authCode))}`),
        }),
      renew: Effect.fn("NameSilo.renew")(function* (domain, years, expiresOn) {
        const { expiresOn: expiresNow } = yield* details(domain);
        if (isRenewed(expiresOn, expiresNow)) return;
        yield* run("renewDomain", { domain, years });
      }),
      find,
      setNameservers: (domain, nameservers) =>
        Effect.asVoid(run("changeNameServers", { domain, ...numbered(nameservers) })),
      setLock: (domain, isLocked) => Effect.asVoid(run(isLocked ? "domainLock" : "domainUnlock", { domain })),
      // NameSilo mails it.
      authCode: (domain) => Effect.as(run("retrieveAuthCode", { domain }), null),
    };
  }),
);
