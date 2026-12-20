/**
 * ResellerClub and its kin, which run the system of LogicBoxes. What only reads
 * is asked for by GET, the rest is posted as a form. Errors come with any
 * status and are told by fields of the answer.
 *
 * Orders belong to a customer, and the people of a domain are contacts with a
 * number. All domains are ordered for the one customer that the operator names
 * in the settings, with a new contact each. Registries that want contacts of a
 * kind of their own, as those of some countries do, refuse them.
 */
import { Array, DateTime, Effect, Option, pipe, Record, Schema, String } from "effect";
import { HttpClientRequest, type UrlParams } from "effect/http";

import * as CalendarDate from "#domain/CalendarDate";
import type { Information } from "#domain/Domains";
import type { RegistrarSettings } from "#domain/Modules";
import * as Phone from "#domain/Phone";
import { nameOf, type Registrant } from "#domain/Registrant";
import { HostName } from "#domain/Text";

import { exchange, Http, json } from "../Http.ts";
import { type ModuleError, refused, unreachable } from "../ModuleError.ts";
import { define, type RegistrarDriver, type Registration } from "../Registrar.ts";
import { contactOf, isRenewed, onItsWay, orderOnce, split } from "./Common.ts";

type Parameters = Readonly<Record<string, UrlParams.Coercible | ReadonlyArray<string>>>;

/** A number that may be written as text. */
const Whole = Schema.Union([Schema.Int, Schema.FiniteFromString.check(Schema.isInt())]);

const Failure = Schema.Struct({
  status: Schema.String.check(Schema.isPattern(/^(error|failed)$/i)),
  message: Schema.optionalKey(Schema.String),
  error: Schema.optionalKey(Schema.String),
  actionstatusdesc: Schema.optionalKey(Schema.String),
});

const Action = Schema.Struct({
  actionstatus: Schema.optionalKey(Schema.String),
  actionstatusdesc: Schema.optionalKey(Schema.String),
});

const Checks = Schema.Record(
  Schema.String,
  /** The costs are told of premium names only. */
  Schema.Struct({ status: Schema.String, costHash: Schema.optionalKey(Schema.Unknown) }),
);

const Nameservers = Schema.Array(HostName);

const Order = Schema.StructWithRest(
  Schema.Struct({
    orderid: Whole,
    currentstatus: Schema.String,
    /** What was last asked for. */
    actiontype: Schema.optionalKey(Schema.String),
    /** In seconds since 1970. An order that is not finished has none. */
    endtime: Schema.optionalKey(Whole),
    orderstatus: Schema.optionalKey(Schema.Union([Schema.Array(Schema.String), Schema.String])),
    domsecret: Schema.optionalKey(Schema.RedactedFromValue(Schema.NonEmptyString)),
  }),
  [Schema.Record(Schema.TemplateLiteral(["ns", Schema.Int]), Schema.Union([HostName, Schema.Literal("")]))],
);
type Order = typeof Order.Type;

const noReason = "ResellerClub did not do it and gives no reason.";

/** What an order that is not active anymore means. All other words are said of domains that exist. */
const over: Readonly<Record<string, Information["status"]>> = {
  "pending delete restorable": "expired",
  deleted: "cancelled",
  archived: "cancelled",
};

const dayOf = ({ endtime }: Order): CalendarDate.CalendarDate | null =>
  pipe(
    Option.fromUndefinedOr(endtime),
    Option.flatMap((seconds) => DateTime.makeZoned(seconds * 1000, { timeZone: "UTC" })),
    Option.map(CalendarDate.ofInstant),
    Option.getOrNull,
  );

/** The registrar lock, which LogicBoxes calls theft protection. */
const isLocked = ({ orderstatus = [] }: Order): boolean => Array.contains(Array.ensure(orderstatus), "transferlock");

const informationOf = (order: Order): Effect.Effect<Information, ModuleError> => {
  const status = String.toLowerCase(order.currentstatus);
  if (status === "inactive") {
    return order.actiontype === "AddTransferDomain"
      ? Effect.succeed(onItsWay)
      : unreachable("ResellerClub has not finished the order yet.");
  }
  return Effect.succeed({
    status: Option.getOrElse(Record.get(over, status), () => "active" as const),
    expiresOn: dayOf(order),
    nameservers: pipe(
      Array.range(1, 13),
      Array.map((number) => order[`ns${number}`]),
      Array.filter(Schema.is(HostName)),
    ),
    isLocked: isLocked(order),
  });
};

const connect = (http: Http["Service"], settings: RegistrarSettings<"resellerclub">) => {
  const base = `https://${settings.sandbox ? "test.httpapi.com" : "httpapi.com"}/api`;
  const credentials = { "auth-userid": settings.resellerId, "api-key": settings.apiKey };

  const send = Effect.fn("ResellerClub.send")(function* (request: HttpClientRequest.HttpClientRequest) {
    const answer = yield* exchange(http.verifying, request);
    const failure = Schema.decodeOption(Schema.fromJsonString(Failure))(answer.text);
    if (Option.isNone(failure)) return answer;
    const { actionstatusdesc, error, message } = failure.value;
    return yield* refused(message ?? error ?? actionstatusdesc ?? noReason);
  });

  const get = <S extends Schema.Constraint>(path: string, parameters: Parameters, schema: S) =>
    Effect.flatMap(
      send(HttpClientRequest.get(`${base}/${path}`, { urlParams: { ...credentials, ...parameters } })),
      json(schema),
    );

  const post = <S extends Schema.Constraint>(path: string, parameters: Parameters, schema: S) =>
    Effect.flatMap(
      send(
        HttpClientRequest.post(`${base}/${path}`).pipe(
          HttpClientRequest.bodyUrlParams({ ...credentials, ...parameters }),
        ),
      ),
      json(schema),
    );

  /** Has something done to a domain. It may be done later, which is told like success. */
  const act = (path: string, parameters: Parameters) =>
    post(path, parameters, Action).pipe(
      Effect.flatMap(({ actionstatus = "", actionstatusdesc = noReason }) =>
        String.toLowerCase(actionstatus) === "failed" ? refused(actionstatusdesc) : Effect.void,
      ),
    );

  const details = (name: HostName) =>
    get("domains/details-by-name.json", { "domain-name": name, options: "All" }, Order);

  const addContact = (registrant: Registrant) => {
    const contact = contactOf(registrant);
    const { callingCode, national } = Phone.split(registrant.phone);
    return post(
      "contacts/add.json",
      {
        "customer-id": settings.customerId,
        type: "Contact",
        name: nameOf(registrant),
        company: contact.organization || "N/A",
        email: contact.email,
        "address-line-1": contact.street,
        "address-line-2": contact.streetMore || undefined,
        city: contact.city,
        state: contact.state,
        country: contact.country,
        zipcode: contact.postcode,
        "phone-cc": callingCode,
        phone: national,
      },
      Whole,
    );
  };

  /** Orders a domain at the expense of the reseller, without an invoice for the customer. */
  const order = (path: string, { idProtection, name, registrant }: Registration, own: Parameters) =>
    orderOnce(
      Effect.flatMap(details(name), informationOf),
      Effect.flatMap(addContact(registrant), (contact) =>
        act(path, {
          "domain-name": name,
          "customer-id": settings.customerId,
          "reg-contact-id": contact,
          "admin-contact-id": contact,
          "tech-contact-id": contact,
          "billing-contact-id": contact,
          "invoice-option": "NoInvoice",
          "purchase-privacy": idProtection,
          "protect-privacy": idProtection,
          // Renewals are ordered by wsctl.
          "auto-renew": false,
          ...own,
        }),
      ),
    );

  return { get, act, details, order };
};

export const resellerclub: Effect.Effect<RegistrarDriver, never, Http> = Effect.map(Http, (http) =>
  define("resellerclub", (settings) => {
    const { act, details, get, order } = connect(http, settings);

    /** Asks for one label with all its extensions at once. */
    const checkLabel = (label: string, names: ReadonlyArray<HostName>) =>
      get(
        "domains/available.json",
        { "domain-name": label, tlds: Array.dedupe(Array.map(names, (name) => split(name)[1])) },
        Checks,
      );

    return {
      check: Effect.fn("ResellerClub.check")(function* (names) {
        const labels = Record.toEntries(Array.groupBy(names, (name) => split(name)[0]));
        const answers = yield* Effect.forEach(labels, ([label, some]) => checkLabel(label, some));
        const known = Record.fromEntries(Array.flatMap(answers, Record.toEntries));
        return Array.map(names, (name) => ({
          name,
          isAvailable: known[name]?.status === "available",
          isPremium: known[name]?.costHash !== undefined,
        }));
      }),
      register: Effect.fn("ResellerClub.register")(function* (registration) {
        const ns = Array.isReadonlyArrayNonEmpty(registration.nameservers)
          ? registration.nameservers
          : yield* get("domains/customer-default-ns.json", { "customer-id": settings.customerId }, Nameservers);
        yield* order("domains/register.json", registration, { years: registration.years, ns });
      }),
      // A transfer gives one year, whatever was ordered.
      transfer: ({ authCode, ...registration }) =>
        order("domains/transfer.json", registration, {
          "auth-code": authCode ?? undefined,
          ns: registration.nameservers,
        }),
      renew: Effect.fn("ResellerClub.renew")(function* (name, years, expiresOn) {
        const known = yield* details(name);
        if (isRenewed(expiresOn, dayOf(known))) return;
        yield* act("domains/renew.json", {
          "order-id": known.orderid,
          years,
          "exp-date": known.endtime,
          "invoice-option": "NoInvoice",
          "auto-renew": false,
        });
      }),
      find: (name) => Effect.flatMap(details(name), informationOf),
      setNameservers: Effect.fn("ResellerClub.setNameservers")(function* (name, nameservers) {
        const { orderid } = yield* details(name);
        yield* act("domains/modify-ns.json", { "order-id": orderid, ns: nameservers });
      }),
      setLock: Effect.fn("ResellerClub.setLock")(function* (name, wanted) {
        const known = yield* details(name);
        if (isLocked(known) === wanted) return;
        const action = wanted ? "enable" : "disable";
        yield* act(`domains/${action}-theft-protection.json`, { "order-id": known.orderid });
      }),
      authCode: (name) =>
        Effect.flatMap(details(name), ({ domsecret }) =>
          domsecret === undefined ? refused("ResellerClub tells no code for this domain.") : Effect.succeed(domsecret),
        ),
    };
  }),
);
