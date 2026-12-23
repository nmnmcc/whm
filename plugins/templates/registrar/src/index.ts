/**
 * Domains through the registrar Acme. The API that this speaks to is made up:
 * change it to that of the registrar, and the answers in the test as well.
 */
import { Domain, Failure, Http, Plugin, Registrar, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, Schema } from "effect";
import { HttpClientRequest } from "effect/http";

import { name, texts } from "./texts.ts";

const Held = Schema.Struct({
  status: Schema.Literals(["active", "expired", "pending", "moving", "gone"]),
  expiresOn: Schema.NullOr(Domain.CalendarDate),
  nameservers: Schema.Array(Registrar.HostName),
  locked: Schema.Boolean,
});

const statuses = {
  active: "active",
  expired: "expired",
  pending: "pending_registration",
  moving: "pending_transfer",
  gone: "transferred_away",
} as const satisfies Record<(typeof Held.Type)["status"], Registrar.Information["status"]>;

const informationOf = ({ expiresOn, locked, nameservers, status }: typeof Held.Type): Registrar.Information => ({
  status: statuses[status],
  expiresOn,
  nameservers,
  isLocked: locked,
});

const Offers = Schema.Array(Schema.Struct({ name: Registrar.HostName, free: Schema.Boolean }));

/**
 * What the registry of an extension asks beside the contacts. wsctl shows it in
 * its forms, keeps the answers with the domain and gives them to `register` and
 * `transfer`. `Registrar.Fields` has what wsctl knows of many registries.
 */
const membership = {
  key: Registrar.FieldKey.make("membership"),
  name: { en: "Membership number" },
  description: { en: "Only members of the cooperative can have a domain that ends in .coop." },
  shape: { _tag: "Line", most: 20, pattern: String.raw`\d+` },
  required: "always",
  isChangeable: false,
} as const satisfies Registrar.RegistryField;

export const registrar = Registrar.make({
  settings: Schema.Struct({ apiKey: Setting.Secret, sandbox: Setting.Flag }),
  // Beyond what all registrars do. Whatever is named here is a function of the registrar below, too.
  abilities: ["authCode"],
  fields: { ".coop": [membership] },
  open: Effect.fnUntraced(function* ({ apiKey, sandbox }) {
    const { verifying: client } = yield* Http.Http;
    const base = sandbox ? "https://sandbox.acme.example/v1" : "https://api.acme.example/v1";

    const ask = <S extends Schema.Codec<unknown, unknown>>(schema: S) =>
      Effect.fnUntraced(function* (request: HttpClientRequest.HttpClientRequest) {
        const answer = yield* Http.exchange(client, HttpClientRequest.bearerToken(request, apiKey));
        // wsctl tries again by itself what could not be reached. What is refused waits for the staff.
        if (answer.status >= 500) return yield* Failure.unreachable(answer.text);
        if (!Http.isSuccess(answer)) return yield* Failure.refused(answer.text);
        return yield* Http.json(schema)(answer);
      });
    const addressOf = (domain: Registrar.HostName): string => `${base}/domains/${domain}`;

    const find = (domain: Registrar.HostName) =>
      Effect.map(ask(Held)(HttpClientRequest.get(addressOf(domain))), informationOf);
    const change = (domain: Registrar.HostName, values: Readonly<Record<string, Schema.Json>>) =>
      Effect.asVoid(
        ask(Held)(HttpClientRequest.patch(addressOf(domain)).pipe(HttpClientRequest.bodyJsonUnsafe(values))),
      );
    /** Orders a domain, unless the answer to an earlier order got lost and the account has it. Says what is known then. */
    const order = (domain: Registrar.HostName, what: "registration" | "transfer", values: Record<string, unknown>) =>
      Registrar.orderOnce(
        find(domain),
        ask(Held)(
          HttpClientRequest.post(`${addressOf(domain)}/${what}`).pipe(HttpClientRequest.bodyJsonUnsafe(values)),
        ),
      ).pipe(
        Effect.flatMap(
          Option.match({ onNone: () => find(domain), onSome: (held) => Effect.succeed(informationOf(held)) }),
        ),
      );

    return {
      isTest: sandbox,
      check: (names) =>
        Effect.map(
          ask(Offers)(
            HttpClientRequest.get(`${base}/offers`).pipe(
              HttpClientRequest.setUrlParam("names", Array.join(names, ",")),
            ),
          ),
          Array.map(({ free, name: domain }) => ({ name: domain, isAvailable: free, premium: null })),
        ),
      find,
      register: Effect.fnUntraced(function* ({ contacts, fields, name: domain, nameservers, years }) {
        const { status } = yield* order(domain, "registration", {
          years,
          nameservers,
          contact: Registrar.contactOf(contacts.registrant),
          membership: fields[membership.key],
        });
        return status === "active" ? "active" : "pending_registration";
      }),
      transfer: ({ authCode, contacts, fields, name: domain, years }) =>
        Effect.asVoid(
          order(domain, "transfer", {
            years,
            authCode,
            contact: Registrar.contactOf(contacts.registrant),
            membership: fields[membership.key],
          }),
        ),
      renew: Effect.fnUntraced(function* ({ expiresOn, name: domain, years }) {
        // A year too many is lost money, so it looks whether an earlier attempt has added them.
        const { expiresOn: now } = yield* find(domain);
        if (!Registrar.isRenewed(expiresOn, now)) yield* change(domain, { addYears: years });
      }),
      setNameservers: (domain, nameservers) => change(domain, { nameservers }),
      setLock: (domain, locked) => change(domain, { locked }),
      authCode: (domain) =>
        Effect.map(
          ask(Schema.Struct({ authCode: Schema.RedactedFromValue(Schema.NonEmptyString) }))(
            HttpClientRequest.get(`${addressOf(domain)}/auth-code`),
          ),
          ({ authCode }) => authCode,
        ),
    };
  }),
});

export default Plugin.make({ name, texts, provides: { registrars: { [name]: registrar } } });
