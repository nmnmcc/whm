/**
 * Namecheap. All commands go to one address, as forms, which keeps the key out
 * of it, and are answered in XML. Namecheap listens only to the addresses that
 * the operator has entered there.
 */
import {
  Array,
  Effect,
  HashSet,
  Option,
  pipe,
  Predicate,
  Record,
  Schema,
  SchemaTransformation,
  Stream,
  String,
  Struct,
} from "effect";
import { Xml } from "effect/encoding";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { CalendarDate } from "#domain/CalendarDate";
import type { Information } from "#domain/Domains";
import type { RegistrarSettings } from "#domain/Modules";
import type { Registrant } from "#domain/Registrant";
import { HostName } from "#domain/Text";

import { type Answer, exchange, Http } from "../Http.ts";
import { isRefusal, ModuleError, refused, unreachable, unsupported } from "../ModuleError.ts";
import { define, type RegistrarDriver } from "../Registrar.ts";
import { contactOf, didNotCome, findOrAwait, isRenewed, onItsWay, orderOnce, split } from "./Common.ts";

/** How many names may be checked at once. */
const mostNames = 50;

/** The numbers of errors within Namecheap, which may pass. */
const passing = HashSet.make("3050900", "5019169", "5050169", "5050900");

/**
 * The elements that a path in an answer leads to, each with its attributes as
 * fields and its text as `text`. The fields are in lower case, because
 * Namecheap does not always use the same capitals.
 */
const elements =
  <S extends Schema.Constraint>(path: ReadonlyArray<string>, schema: S) =>
  ({ status, text }: Answer) =>
    Stream.make(text).pipe(
      Stream.pipeThroughChannel(Xml.decodeString()),
      Stream.pipeThroughChannel(Xml.elements(["ApiResponse", ...path])),
      Stream.map(({ attributes, children }) => ({
        ...Record.mapKeys(attributes, String.toLowerCase),
        text: Array.join(Array.filter(children, Predicate.isString), ""),
      })),
      Stream.runCollect,
      Effect.flatMap(Schema.decodeUnknownEffect(schema)),
      Effect.mapError(
        () => new ModuleError({ reason: "Unreachable", detail: `The answer makes no sense (status ${status}).` }),
      ),
    );

const Flag = Schema.Literals(["true", "True", "false", "False"]).pipe(
  Schema.decodeTo(
    Schema.Boolean,
    SchemaTransformation.transform({
      decode: (text) => text === "true" || text === "True",
      encode: (flag) => (flag ? "true" : "false"),
    }),
  ),
);

/** A day written `MM/DD/YYYY`. */
const Day = Schema.Trim.pipe(
  Schema.decodeTo(
    CalendarDate,
    SchemaTransformation.transform({
      decode: String.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$1-$2"),
      encode: String.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$2/$3/$1"),
    }),
  ),
);

const Outcome = Schema.Tuple([Schema.Struct({ status: Schema.Literals(["OK", "ERROR"]) })]);
const Errors = Schema.NonEmptyArray(Schema.Struct({ number: Schema.String, text: Schema.Trim }));
const Checks = Schema.Array(Schema.Struct({ domain: HostName, available: Flag, ispremiumname: Flag }));
const Transfer = Schema.Tuple([
  Schema.Struct({ transfer: Schema.optionalKey(Flag), statusdescription: Schema.optionalKey(Schema.String) }),
]);
const Transfers = Schema.Array(
  Schema.Struct({ domainname: HostName, status: Schema.String, statusdescription: Schema.String }),
);
/** A domain that is shared with the account may come without a status. */
const Details = Schema.Tuple([Schema.Struct({ status: Schema.optionalKey(Schema.String) })]);
const Expiry = Schema.Tuple([Schema.Struct({ text: Day })]);
const Nameservers = Schema.Array(Schema.Struct({ text: HostName }));
const Lock = Schema.Tuple([Schema.Struct({ registrarlockstatus: Flag })]);

const noReason = "Namecheap did not do it and gives no reason.";

type Parameters = Readonly<Record<string, UrlParams.Coercible>>;

const yesOrNo = (answer: boolean): string => (answer ? "yes" : "no");

/** The registrant in each of the four roles that a domain has. */
const contacts = (registrant: Registrant): Parameters => {
  const contact = contactOf(registrant);
  const fields = {
    FirstName: contact.givenName,
    LastName: contact.familyName,
    OrganizationName: contact.organization,
    Address1: contact.street,
    Address2: contact.streetMore,
    City: contact.city,
    StateProvince: contact.state,
    PostalCode: contact.postcode,
    Country: contact.country,
    Phone: contact.phone,
    EmailAddress: contact.email,
  };
  const inRole = (role: string) =>
    pipe(
      Record.filter(fields, String.isNonEmpty),
      Record.mapKeys((field) => `${role}${field}`),
    );
  return { ...inRole("Registrant"), ...inRole("Tech"), ...inRole("Admin"), ...inRole("AuxBilling") };
};

const connect = (http: Http["Service"], settings: RegistrarSettings<"namecheap">) => {
  const host = settings.sandbox ? "api.sandbox.namecheap.com" : "api.namecheap.com";

  const run = Effect.fn("Namecheap.run")(function* (command: string, parameters: Parameters) {
    const answer = yield* exchange(
      http.verifying,
      HttpClientRequest.post(`https://${host}/xml.response`).pipe(
        HttpClientRequest.bodyUrlParams({
          ApiUser: settings.apiUser,
          ApiKey: settings.apiKey,
          UserName: settings.account || settings.apiUser,
          ClientIp: settings.clientIp,
          Command: `namecheap.domains.${command}`,
          ...parameters,
        }),
      ),
    );
    const [{ status }] = yield* elements([], Outcome)(answer);
    if (status === "OK") return answer;
    const errors = yield* elements(["Errors", "Error"], Errors)(answer);
    const detail = pipe(
      errors,
      Array.map(({ number, text }) => `${text} (${number})`),
      Array.join("; "),
    );
    const mayPass = Array.some(errors, ({ number }) => HashSet.has(passing, number));
    return yield* mayPass ? unreachable(detail) : refused(detail);
  });

  /** Runs a command and reads the elements that a path in its result leads to. */
  const ask = <S extends Schema.Constraint>(
    command: string,
    parameters: Parameters,
    path: ReadonlyArray<string>,
    schema: S,
  ) => Effect.flatMap(run(command, parameters), elements(["CommandResponse", ...path], schema));

  /** Runs a command whose result says in an attribute whether it was obeyed. */
  const order = (command: string, parameters: Parameters, result: string, attribute: string) =>
    ask(command, parameters, [result], Schema.Tuple([Schema.Struct({ [attribute]: Flag })])).pipe(
      Effect.flatMap(([outcome]) => (outcome[attribute] === true ? Effect.void : refused(noReason))),
    );

  const details = Effect.fn("Namecheap.details")(function* (name: HostName) {
    const answer = yield* run("getInfo", { DomainName: name });
    const read = <S extends Schema.Constraint>(path: ReadonlyArray<string>, schema: S) =>
      elements(["CommandResponse", "DomainGetInfoResult", ...path], schema)(answer);
    const [{ status }] = yield* read([], Details);
    const [{ text: expiresOn }] = yield* read(["DomainDetails", "ExpiredDate"], Expiry);
    const nameservers = yield* read(["DnsDetails", "Nameserver"], Nameservers);
    return {
      status: status === "Expired" ? "expired" : "active",
      expiresOn,
      nameservers: Array.map(nameservers, Struct.get("text")),
    } satisfies Partial<Information>;
  });

  /** How the latest transfer to the account stands, unless it has brought the domain. */
  const transferOf = (name: HostName) =>
    ask(
      "transfer.getList",
      { ListType: "ALL", SearchTerm: name, SortBy: "TRANSFERDATE_DESC", PageSize: 100 },
      ["TransferGetListResult", "Transfer"],
      Transfers,
    ).pipe(
      Effect.map((transfers) =>
        pipe(
          Array.findFirst(transfers, ({ domainname }) => domainname === name),
          Option.filter(({ status }) => status !== "COMPLETED"),
          Option.map(({ status, statusdescription }) =>
            status === "CANCELLED" ? didNotCome(statusdescription) : onItsWay,
          ),
        ),
      ),
    );

  /** Not every registry has such a lock. */
  const isLocked = (name: HostName) =>
    ask("getRegistrarLock", { DomainName: name }, ["DomainGetRegistrarLockResult"], Lock).pipe(
      Effect.map(([{ registrarlockstatus }]) => registrarlockstatus),
      Effect.catchIf(isRefusal, () => Effect.succeed(null)),
    );

  const find = (name: HostName) =>
    findOrAwait(
      Effect.flatMap(details(name), (known) =>
        Effect.map(isLocked(name), (locked) => ({ ...known, isLocked: locked })),
      ),
      transferOf(name),
    );

  return { ask, order, details, find };
};

export const namecheap: Effect.Effect<RegistrarDriver, never, Http> = Effect.map(Http, (http) =>
  define("namecheap", (settings) => {
    const { ask, details, find, order } = connect(http, settings);
    return {
      check: Effect.fn("Namecheap.check")(function* (names) {
        const answers = yield* Effect.forEach(Array.chunksOf(names, mostNames), (some) =>
          ask("check", { DomainList: Array.join(some, ",") }, ["DomainCheckResult"], Checks),
        );
        return Array.map(names, (name) => {
          const found = Array.findFirst(Array.flatten(answers), ({ domain }) => domain === name);
          return {
            name,
            isAvailable: Option.exists(found, Struct.get("available")),
            isPremium: Option.exists(found, Struct.get("ispremiumname")),
          };
        });
      }),
      register: ({ idProtection, name, nameservers, registrant, years }) =>
        orderOnce(
          find(name),
          order(
            "create",
            {
              DomainName: name,
              Years: years,
              Nameservers: Array.isReadonlyArrayEmpty(nameservers) ? undefined : Array.join(nameservers, ","),
              AddFreeWhoisguard: yesOrNo(idProtection),
              WGEnabled: yesOrNo(idProtection),
              ...contacts(registrant),
            },
            "DomainCreateResult",
            "registered",
          ),
        ),
      // The domain keeps its contacts and nameservers, and gets one year, whatever was ordered.
      transfer: ({ authCode, idProtection, name }) =>
        orderOnce(
          find(name),
          ask(
            "transfer.create",
            {
              DomainName: name,
              Years: 1,
              EPPCode: authCode ?? undefined,
              AddFreeWhoisguard: yesOrNo(idProtection),
              WGenable: yesOrNo(idProtection),
            },
            ["DomainTransferCreateResult"],
            Transfer,
          ).pipe(
            Effect.flatMap(([{ statusdescription, transfer }]) =>
              transfer === false ? refused(statusdescription ?? noReason) : Effect.void,
            ),
          ),
        ),
      renew: Effect.fn("Namecheap.renew")(function* (name, years, expiresOn) {
        const known = yield* details(name);
        if (isRenewed(expiresOn, known.expiresOn)) return;
        yield* order("renew", { DomainName: name, Years: years }, "DomainRenewResult", "renew");
      }),
      find,
      setNameservers: (name, nameservers) => {
        const [SLD, TLD] = split(name);
        return order(
          "dns.setCustom",
          { SLD, TLD, Nameservers: Array.join(nameservers, ",") },
          "DomainDNSSetCustomResult",
          "updated",
        );
      },
      setLock: (name, isLocked) =>
        order(
          "setRegistrarLock",
          { DomainName: name, LockAction: isLocked ? "LOCK" : "UNLOCK" },
          "DomainSetRegistrarLockResult",
          "issuccess",
        ),
      authCode: () => unsupported("Namecheap gives the code on its website only."),
    };
  }),
);
