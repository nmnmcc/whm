/**
 * NameSilo. Each operation has an address of its own and is asked for by GET
 * only, with the key among the parameters. Answers are read in XML: in their
 * JSON a thing that comes more than once may have the same key each time, of
 * which only the last would be left.
 */
import { Domain, Failure, Http, Registrar, Setting } from "@nmnmcc/wsctl/plugin";
import {
  Array,
  BigDecimal,
  Effect,
  Equal,
  HashSet,
  Option,
  Order,
  pipe,
  Predicate,
  Record,
  Redacted,
  Ref,
  Result,
  Schema,
  Stream,
  String,
  Struct,
} from "effect";
import { Base64, Xml } from "effect/encoding";
import { HttpClientRequest, type UrlParams } from "effect/http";

import { attributes } from "./attributes.ts";

const Settings = Schema.Struct({ sandbox: Setting.Flag, apiKey: Setting.Secret });

/** How many names may be checked at once. */
const mostNames = 200;
/** How many domains are told at once. */
const mostDomains = 500;
/** How many contact profiles are told at once. */
const mostProfiles = 1000;
/** To how many addresses a mailbox may lead. */
const mostTargets = 5;

/** The name servers that answer with the records kept at NameSilo, as its instructions name them. */
const ownNameservers = [
  Domain.HostName.make("ns1.dnsowl.com"),
  Domain.HostName.make("ns2.dnsowl.com"),
  Domain.HostName.make("ns3.dnsowl.com"),
];
/** All of its name servers are below these, also those that it has had before or sells. */
const ownDomains = [".dnsowl.com", ".namesilo.com"];
const isServedBy = (nameservers: ReadonlyArray<Domain.HostName>) =>
  Array.isReadonlyArrayNonEmpty(nameservers) &&
  Array.every(nameservers, (host) => Array.some(ownDomains, (own) => String.endsWith(own)(host)));

const usDollar = Domain.CurrencyCode.make("USD");

/**
 * Success; success with the nameservers or with the contact of the account,
 * because ours were not accepted; and nothing to do, because the domain was
 * locked, unlocked, private or public already.
 */
const done = HashSet.make("300", "301", "302", "252", "253", "255", "256");
/** The registry does not answer, NameSilo has an error, or still works on an earlier request. */
const passing = HashSet.make("115", "201", "400");

const textOf = ({ children }: Xml.Element): string =>
  String.trim(Array.join(Array.filter(children, Predicate.isString), ""));

/**
 * An element as an object: its name, its text, its attributes, and the texts
 * of the elements in it by their names. Those that may come more than once are
 * in `lists`.
 */
const contentOf = (element: Xml.Element) => {
  const lists = pipe(
    element.children,
    Array.filter((child): child is Xml.Element => !Predicate.isString(child)),
    Array.groupBy(({ name }) => name),
    Record.map(Array.map(textOf)),
  );
  return {
    ...element.attributes,
    ...Record.map(lists, Array.headNonEmpty),
    lists,
    name: element.name,
    text: textOf(element),
  };
};

/** The elements that a path in a reply leads to. */
const elements =
  (path: ReadonlyArray<string>) =>
  ({ status, text }: Http.Answer) =>
    Stream.make(text).pipe(
      Stream.pipeThroughChannel(Xml.decodeString()),
      Stream.pipeThroughChannel(Xml.elements(["namesilo", "reply", ...path])),
      Stream.map(contentOf),
      Stream.runCollect,
      Effect.catchTag("XmlError", () => Failure.unreachable(`The answer makes no sense (status ${status}).`)),
    );

/** The element that a path leads to. */
const only =
  <S extends Schema.ConstraintDecoder<unknown>>(schema: S, path: ReadonlyArray<string> = []) =>
  (answer: Http.Answer) =>
    elements(path)(answer).pipe(
      Effect.flatMap(([found]) => Schema.decodeEffect(schema)(found)),
      Effect.catchTag("SchemaError", () => Failure.unreachable(`The answer makes no sense (status ${answer.status}).`)),
    );

/** The elements that a path leads to, without those that make no sense. */
const several =
  <S extends Schema.ConstraintDecoder<unknown>>(schema: S, path: ReadonlyArray<string>) =>
  (answer: Http.Answer) =>
    Effect.map(elements(path)(answer), (found) =>
      Array.getSomes(Array.map(found, (one) => Schema.decodeOption(schema)(one))),
    );

const Outcome = Schema.Struct({ code: Schema.String, detail: Schema.String });
const Available = Schema.Struct({
  text: Domain.HostName,
  price: Schema.optionalKey(Schema.String),
  premium: Schema.optionalKey(Schema.String),
  duration: Schema.optionalKey(Schema.String),
});
const Details = Schema.Struct({ expires: Domain.CalendarDate, status: Schema.String, locked: Schema.String });
const Owned = Schema.Struct({ text: Domain.HostName, expires: Schema.optionalKey(Domain.CalendarDate) });
const Pages = Schema.Struct({ total: Schema.optionalKey(Schema.FiniteFromString) });
const Nameserver = Schema.Struct({ text: Domain.HostName, position: Schema.FiniteFromString });
const TransferStatus = Schema.Struct({ status: Schema.String, message: Schema.optionalKey(Schema.String) });
const Verifiable = Schema.Struct({ email_verification_required: Schema.String });
const VerifiedAddress = Schema.Struct({ email_address: Schema.String, verified: Schema.String });
const Added = Schema.Struct({ contact_id: Schema.String });
const Listed = Schema.Struct({
  record_id: Schema.String,
  type: Schema.String,
  host: Schema.String,
  value: Schema.String,
  ttl: Schema.String,
  distance: Schema.optionalKey(Schema.String),
});
const ForwardGroup = Schema.Struct({
  email: Schema.String,
  lists: Schema.Struct({ forwards_to: Schema.Array(Schema.String) }),
});
const ListedHost = Schema.Struct({ host: Schema.String, lists: Schema.Struct({ ip: Schema.Array(Schema.String) }) });
const ListedKeys = Schema.Array(
  Schema.Struct({
    digest: Schema.String,
    digest_type: Schema.FiniteFromString,
    algorithm: Schema.FiniteFromString,
    key_tag: Schema.FiniteFromString,
  }),
);
const Price = Schema.Struct({
  name: Registrar.Extension,
  registration: Schema.optionalKey(Schema.String),
  transfer: Schema.optionalKey(Schema.String),
  renew: Schema.optionalKey(Schema.String),
});

/** What NameSilo calls the roles of contacts. */
const roleNames = {
  registrant: "registrant",
  admin: "administrative",
  tech: "technical",
  billing: "billing",
} as const satisfies Record<Registrar.Role, string>;

const ContactIds = Schema.Struct({
  registrant: Schema.String,
  administrative: Schema.String,
  technical: Schema.String,
  billing: Schema.String,
});
type ContactIds = typeof ContactIds.Type;

const maybeMissing = Schema.optionalKey(Schema.String);
const ListedProfile = Schema.Struct({
  contact_id: Schema.String,
  first_name: maybeMissing,
  last_name: maybeMissing,
  company: maybeMissing,
  address: maybeMissing,
  address2: maybeMissing,
  city: maybeMissing,
  state: maybeMissing,
  zip: maybeMissing,
  country: maybeMissing,
  email: maybeMissing,
  phone: maybeMissing,
  usnc: maybeMissing,
  usap: maybeMissing,
});

/** NameSilo has many words for how a transfer stands. These are in those for one that came to nothing. */
const failed = /reject|fail|cancel|timed? out|elsewhere/i;

type Parameters = Readonly<Record<string, UrlParams.Coercible>>;

const oneOrZero = (answer: boolean): number => (answer ? 1 : 0);

/** Several values as `ns1`, `ns2` and so on. */
const numbered = (prefix: string, values: ReadonlyArray<string>): Parameters =>
  Record.fromEntries(Array.map(values, (value, index) => [`${prefix}${index + 1}`, value]));

/** A contact in the parameters of NameSilo. */
const fieldsOf = (registrant: Registrar.Registrant) => {
  const contact = Registrar.contactOf(registrant);
  return {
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
};
type Fields = ReturnType<typeof fieldsOf>;

/** NameSilo ignores a contact that lacks any field it demands, so none of them is empty (see `contactOf`). */
const filled = (fields: Fields): Parameters => Record.filter(fields, String.isNonEmpty);

/** What the registry of .us was told of a contact, or shall be. */
type Told = Readonly<Record<string, string>>;

/** A contact that the account keeps, and that any number of its domains may have. */
interface Profile {
  readonly id: string;
  readonly fields: Readonly<Record<keyof Fields, string>>;
  readonly told: Told;
}

const profileOf = (listed: typeof ListedProfile.Type): Profile => ({
  id: listed.contact_id,
  fields: {
    fn: listed.first_name ?? "",
    ln: listed.last_name ?? "",
    cp: listed.company ?? "",
    ad: listed.address ?? "",
    ad2: listed.address2 ?? "",
    cy: listed.city ?? "",
    st: listed.state ?? "",
    zp: listed.zip ?? "",
    ct: listed.country ?? "",
    em: listed.email ?? "",
    ph: listed.phone ?? "",
  },
  told: { usnc: listed.usnc ?? "", usap: listed.usap ?? "" },
});

const digitsOf = String.replaceAll(/\D/g, "");

/** Whether two contacts are the same. Telephone numbers come back with other signs between their digits. */
const isSame = (one: Profile["fields"], other: Profile["fields"]): boolean => {
  const plain = (fields: Profile["fields"]) => ({ ...fields, ph: digitsOf(fields.ph) });
  return Equal.equals(plain(one), plain(other));
};

/** Whether a profile stands for a contact, of whom a registry has to be told this. */
const standsFor = ({ fields, told }: Profile, wanted: Fields, toTell: Told): boolean =>
  isSame(fields, wanted) && Record.every(toTell, (value, parameter) => told[parameter] === value);

/** An amount in US dollars, in which NameSilo keeps the funds that orders are paid from. */
const costOf = (text = ""): Registrar.Cost | null =>
  pipe(
    Option.some(text),
    Option.filter(String.isNonEmpty),
    Option.flatMap(BigDecimal.fromString),
    Option.match({ onNone: () => null, onSome: (amount) => ({ amount, currency: usDollar }) }),
  );

/** The name of something below a domain without the domain. */
const before = (domain: Domain.HostName, name: string): string => String.slice(0, -domain.length - 1)(name);

/** A record as NameSilo has it, and what wsctl makes of it if it knows its kind. */
interface Kept {
  readonly id: string;
  readonly line: string;
  readonly record: Option.Option<Registrar.ZoneRecord>;
}

/** Hosts are listed with the domain, and added without it. */
const keptOf =
  (domain: Domain.HostName) =>
  ({ distance, host, record_id, ttl, type, value }: typeof Listed.Type): Kept => {
    const whole = String.toLowerCase(host);
    return {
      id: record_id,
      line: `${host} ${type} ${value}`,
      // Of records of service, for example, parts are missing here, so they are none that wsctl knows.
      record: Schema.decodeUnknownOption(Registrar.ZoneRecord)({
        _tag: type,
        host: whole === domain ? "@" : String.endsWith(`.${domain}`)(whole) ? before(domain, whole) : "",
        ttl: Number(ttl),
        address: value,
        target: value,
        text: value,
        priority: Number(distance),
      }),
    };
  };

const cannotTell = ({ _tag }: Registrar.ZoneRecord) =>
  Failure.refused(`NameSilo cannot be told of records of the kind ${_tag}.`);

/** The value of a record and, for mail, its priority. */
const valuesOf = (record: Registrar.ZoneRecord): Effect.Effect<Parameters, Failure.ModuleError> =>
  Registrar.ZoneRecord.match(record, {
    A: ({ address }) => Effect.succeed({ rrvalue: address }),
    AAAA: ({ address }) => Effect.succeed({ rrvalue: address }),
    CNAME: ({ target }) => Effect.succeed({ rrvalue: target }),
    MX: ({ priority, target }) => Effect.succeed({ rrvalue: target, rrdistance: priority }),
    TXT: ({ text }) => Effect.succeed({ rrvalue: text }),
    // Its documentation has no place for their priority.
    SRV: cannotTell,
    Redirect: cannotTell,
    Frame: cannotTell,
  });

const parametersOf = (record: Registrar.ZoneRecord): Effect.Effect<Parameters, Failure.ModuleError> =>
  Effect.map(valuesOf(record), (values) => ({
    rrhost: record.host === "@" ? "" : record.host,
    ...values,
    rrttl: record.ttl,
  }));

/** A record that is there, of a kind that wsctl knows. */
interface Known {
  readonly id: string;
  readonly record: Registrar.ZoneRecord;
}

/** A record that shall be there, and how NameSilo is told of it. */
interface Wanted {
  readonly record: Registrar.ZoneRecord;
  readonly parameters: Parameters;
}

/**
 * What leads from the records that are there to those that are wanted: some
 * are changed, some have to go before others can come, and the rest goes when
 * all others are there, so that a failure in between loses as little as it can.
 */
const planOf = (kept: ReadonlyArray<Kept>, wanted: ReadonlyArray<Wanted>) => {
  const present = Array.flatMap(kept, ({ id, record }): ReadonlyArray<Known> =>
    Option.match(record, { onNone: () => [], onSome: (known) => [{ id, record: known }] }),
  );
  const isThere = ({ record }: Wanted) => Array.some(present, (known) => Equal.equals(known.record, record));
  const isWanted = ({ record }: Known) => Array.some(wanted, (one) => Equal.equals(one.record, record));
  const missing = Array.filter(wanted, (one) => !isThere(one));
  // Each record that is not wanted can become one that is missing.
  const [surplus, changes] = Array.mapAccum(
    missing,
    Array.filter(present, (known) => !isWanted(known)),
    (some, { parameters, record }) => {
      const replaced = Array.findFirst(some, (known) => Registrar.replaces(record, known.record));
      return [
        Array.filter(some, (known) => !Option.contains(replaced, known)),
        Option.match(replaced, {
          onNone: () => Result.succeed({ record, parameters }),
          onSome: ({ id }) => Result.fail({ id, parameters }),
        }),
      ];
    },
  );
  const isInTheWay = (known: Known) => Array.some(missing, ({ record }) => Registrar.excludes(record, known.record));
  return {
    changed: Array.getFailures(changes),
    inTheWay: Array.filter(surplus, isInTheWay),
    added: Array.getSuccesses(changes),
    left: Array.filter(surplus, (known) => !isInTheWay(known)),
  };
};

/** The addresses of a host that make sense. */
const addressesOf = (texts: ReadonlyArray<string>): Registrar.Host["addresses"] =>
  Array.getSomes(Array.map(texts, (text) => Schema.decodeOption(Schema.Union([Registrar.Ipv4, Registrar.Ipv6]))(text)));

const mailboxesOf = (forwards: ReadonlyArray<Registrar.Forward>) =>
  Array.dedupe(Array.map(forwards, Struct.get("mailbox")));
const targetsOf = (forwards: ReadonlyArray<Registrar.Forward>, mailbox: string) =>
  Array.map(
    Array.filter(forwards, (one) => one.mailbox === mailbox),
    Struct.get("target"),
  );

const connect = (http: Http.Http["Service"], settings: typeof Settings.Type) => {
  const address = settings.sandbox ? "ote.namesilo.com" : "www.namesilo.com";

  const run = Effect.fn("NameSilo.run")(function* (operation: string, parameters: Parameters) {
    const answer = yield* Http.exchange(
      http.verifying,
      HttpClientRequest.get(`https://${address}/api/${operation}`, {
        urlParams: { version: 1, type: "xml", key: settings.apiKey, ...parameters },
      }),
    );
    const { code, detail } = yield* only(Outcome)(answer);
    if (HashSet.has(done, code)) return answer;
    const told = `${detail} (${code})`;
    return yield* HashSet.has(passing, code) ? Failure.unreachable(told) : Failure.refused(told);
  });

  const details = Effect.fn("NameSilo.details")(function* (domain: Domain.HostName) {
    const answer = yield* run("getDomainInfo", { domain });
    const { expires, locked, status } = yield* only(Details)(answer);
    const nameservers = yield* several(Nameserver, ["nameservers", "nameserver"])(answer);
    return {
      status: String.startsWith("expired")(String.toLowerCase(status)) ? "expired" : "active",
      expiresOn: expires,
      nameservers: pipe(
        nameservers,
        Array.sortWith(({ position }) => position, Order.Number),
        Array.map(Struct.get("text")),
      ),
      isLocked: locked === "Yes" ? true : locked === "No" ? false : null,
    } satisfies Registrar.Information;
  });

  /** How the latest transfer to the account stands, unless it has brought the domain. */
  const transferOf = (domain: Domain.HostName) =>
    Effect.flatMap(run("checkTransferStatus", { domain }), only(TransferStatus)).pipe(
      Effect.map(({ message = "", status }) =>
        /complete/i.test(status)
          ? Option.none()
          : Option.some(failed.test(status) ? Registrar.didNotCome(message || status) : Registrar.onItsWay),
      ),
    );

  const find = (name: Domain.HostName) => Registrar.findOrAwait(details(name), transferOf(name));

  const contactIdsOf = (domain: Domain.HostName) =>
    Effect.flatMap(run("getDomainInfo", { domain }), only(ContactIds, ["contact_ids"]));

  const profiles = (parameters: Parameters) =>
    Effect.map(
      Effect.flatMap(run("contactList", parameters), several(ListedProfile, ["contact"])),
      Array.map(profileOf),
    );

  const everyProfile = Stream.runCollect(
    Stream.paginate(0, (offset) =>
      Effect.map(
        profiles({ offset }),
        (some) => [some, some.length < mostProfiles ? Option.none() : Option.some(offset + some.length)] as const,
      ),
    ),
  );

  const profile = (id: string) =>
    Effect.flatMap(profiles({ contact_id: id }), (found) =>
      Option.match(
        Array.findFirst(found, (one) => one.id === id),
        { onNone: () => Failure.refused(`NameSilo does not tell of contact ${id}.`), onSome: Effect.succeed },
      ),
    );

  /** The profiles of contacts. Only those that the account does not have are made, so that they do not pile up. */
  const identify = Effect.fn("NameSilo.identify")(function* (
    contacts: Readonly<Record<Registrar.Role, Fields>>,
    ofRegistrant: Told,
  ) {
    const known = yield* Ref.make<ReadonlyArray<Profile>>(yield* everyProfile);
    const idOf = Effect.fnUntraced(function* (fields: Fields, told: Told) {
      const found = Array.findFirst(yield* Ref.get(known), (one) => standsFor(one, fields, told));
      if (Option.isSome(found)) return found.value.id;
      const { contact_id: id } = yield* Effect.flatMap(run("contactAdd", { ...filled(fields), ...told }), only(Added));
      yield* Ref.update(known, Array.append({ id, fields, told }));
      return id;
    });
    return yield* Effect.all({
      registrant: idOf(contacts.registrant, ofRegistrant),
      administrative: idOf(contacts.admin, {}),
      technical: idOf(contacts.tech, {}),
      billing: idOf(contacts.billing, {}),
    });
  });

  /** Gives a domain these contacts in the roles that have others. NameSilo does it some time after it has answered. */
  const associate = Effect.fn("NameSilo.associate")(function* (domain: Domain.HostName, wanted: ContactIds) {
    const present = yield* contactIdsOf(domain);
    const changed = Record.filter(wanted, (id, role) => present[role] !== id);
    if (Record.isEmptyRecord(changed)) return;
    yield* run("contactDomainAssociate", { domain, ...changed });
  });

  /**
   * Orders a domain. An order takes one contact, so where there are several
   * the others follow once the account has the domain. That it got another
   * contact than ours, for example, must not go unnoticed.
   */
  const order = Effect.fn("NameSilo.order")(function* (
    operation: string,
    {
      contacts,
      fields: values,
      idProtection,
      name,
      nameservers,
    }: Pick<Registrar.Transfer, "contacts" | "fields" | "idProtection" | "name" | "nameservers">,
    own: Parameters,
  ) {
    const warn = (detail: string) => Effect.logWarning(`NameSilo: ${name}: ${detail}`);
    const fields = Record.map(contacts, fieldsOf);
    const isOne = Array.every(Record.values(fields), (other) => Equal.equals(other, fields.registrant));
    const told = Registrar.Attributes.toldOf(attributes, name, values);
    const ids = isOne ? null : yield* identify(fields, told);
    yield* Registrar.orderOnce(
      find(name),
      run(operation, {
        domain: name,
        private: oneOrZero(idProtection),
        // Renewals are ordered by wsctl.
        auto_renew: 0,
        ...numbered("ns", nameservers),
        ...(ids === null ? { ...filled(fields.registrant), ...told } : { contact_id: ids.registrant }),
        ...own,
      }).pipe(
        Effect.flatMap(only(Outcome)),
        Effect.flatMap(({ code, detail }) => (code === "300" ? Effect.void : warn(detail))),
      ),
    );
    if (ids === null) return;
    // The domain is ordered and paid for, whatever becomes of its contacts.
    yield* Effect.catchIf(associate(name, ids), Failure.isRefusal, ({ detail }) => warn(detail));
  });

  const recordsOf = (domain: Domain.HostName) =>
    Effect.map(
      Effect.flatMap(run("dnsListRecords", { domain }), several(Listed, ["resource_record"])),
      Array.map(keptOf(domain)),
    );

  const forwardsOf = (domain: Domain.HostName) =>
    Effect.map(
      Effect.flatMap(run("listEmailForwards", { domain }), several(ForwardGroup, ["addresses"])),
      Array.flatMap(({ email, lists }) =>
        Array.getSomes(
          Array.map(lists.forwards_to, (target) =>
            Schema.decodeOption(Registrar.Forward)({ mailbox: String.replace(/@[^@]*$/, "")(email), target }),
          ),
        ),
      ),
    );

  const hostsOf = (domain: Domain.HostName) =>
    Effect.map(
      Effect.flatMap(run("listRegisteredNameServers", { domain }), several(ListedHost, ["hosts"])),
      Array.filterMap(({ host, lists }) =>
        Result.map(Schema.decodeResult(Domain.HostName)(`${host}.${domain}`), (name) => ({
          name,
          addresses: addressesOf(lists.ip),
        })),
      ),
    );

  /** None is left out: a domain with a key that nobody can read is signed all the same. */
  const keysOf = (domain: Domain.HostName) =>
    Effect.flatMap(run("dnsSecListRecords", { domain }), elements(["ds_record"])).pipe(
      Effect.flatMap(Schema.decodeUnknownEffect(ListedKeys)),
      Effect.map(
        Array.map(({ algorithm, digest, digest_type: digestType, key_tag: keyTag }) => ({
          keyTag,
          algorithm,
          digestType,
          digest: String.toUpperCase(digest),
        })),
      ),
      Effect.flatMap(Schema.decodeEffect(Schema.Array(Registrar.SigningKey))),
      Effect.catchTag("SchemaError", () => Failure.unreachable("The list of keys makes no sense.")),
    );

  return {
    run,
    details,
    find,
    contactIdsOf,
    profile,
    identify,
    associate,
    order,
    recordsOf,
    forwardsOf,
    hostsOf,
    keysOf,
  };
};

/** How a key is named when it is added or removed. */
const toldOf = ({ algorithm, digest, digestType, keyTag }: Registrar.SigningKey) => ({
  digest,
  keyTag,
  digestType,
  alg: algorithm,
});

export const namesilo = Registrar.make({
  settings: Settings,
  abilities: [
    "authCode",
    "contacts",
    "verification",
    "forwards",
    "idProtection",
    "hosts",
    "signing",
    "restore",
    "inventory",
    "prices",
  ],
  recordKinds: ["A", "AAAA", "CNAME", "MX", "TXT"],
  fields: Registrar.Attributes.askedIn(attributes),
  open: (settings) =>
    Effect.map(Http.Http, (http) => {
      const account = connect(http, settings);
      const { details, find, forwardsOf, hostsOf, keysOf, order, recordsOf, run } = account;
      const registrantOf = (domain: Domain.HostName) =>
        Effect.flatMap(account.contactIdsOf(domain), ({ registrant }) => account.profile(registrant));

      return {
        isTest: settings.sandbox,
        check: Effect.fn("NameSilo.check")(function* (names) {
          const answers = yield* Effect.forEach(Array.chunksOf(names, mostNames), (some) =>
            Effect.flatMap(
              run("checkRegisterAvailability", { domains: Array.join(some, ",") }),
              // The names that are taken or make no sense come in other lists.
              several(Available, ["available", "domain"]),
            ),
          );
          const available = Array.flatten(answers);
          return Array.map(names, (name) => {
            const found = Array.findFirst(available, ({ text }) => text === name);
            return {
              name,
              isAvailable: Option.isSome(found),
              premium: pipe(
                found,
                Option.filter(({ premium }) => premium === "1"),
                Option.match({
                  onNone: () => null,
                  // What it costs to renew is not told, nor what one year of several costs.
                  onSome: ({ duration, price }) => ({ register: duration === "1" ? costOf(price) : null, renew: null }),
                }),
              ),
            };
          });
        }),
        register: ({ premium, years, ...registration }) =>
          Predicate.isNull(premium)
            ? Effect.as(order("registerDomain", registration, { years }), "active" as const)
            : // An order cannot say which price is accepted.
              Failure.refused("NameSilo has no way to order a premium name at an agreed price."),
        // A transfer gives one year, whatever was ordered.
        transfer: ({ authCode, ...registration }) =>
          order("transferDomain", registration, {
            // Codes have signs that NameSilo would take for HTML.
            auth: Predicate.isNull(authCode)
              ? undefined
              : Redacted.make(`base64:${Base64.encode(Redacted.value(authCode))}`),
          }),
        renew: Effect.fn("NameSilo.renew")(function* ({ expiresOn, name: domain, years }) {
          const { expiresOn: expiresNow } = yield* details(domain);
          if (Registrar.isRenewed(expiresOn, expiresNow)) return;
          yield* run("renewDomain", { domain, years });
        }),
        // NameSilo has no operation for this: to renew a domain in its restoration
        // period is to restore it, unless the operator has forbidden that there.
        restore: (domain) =>
          Effect.asVoid(Registrar.orderOnce(details(domain), run("renewDomain", { domain, years: 1 }))),
        find,
        setNameservers: (domain, nameservers) =>
          Effect.asVoid(
            run("changeNameServers", {
              domain,
              ...numbered("ns", Array.isReadonlyArrayNonEmpty(nameservers) ? nameservers : ownNameservers),
            }),
          ),
        setLock: (domain, isLocked) => Effect.asVoid(run(isLocked ? "domainLock" : "domainUnlock", { domain })),
        // NameSilo mails it.
        authCode: (domain) => Effect.as(run("retrieveAuthCode", { domain }), null),
        contacts: {
          get: Effect.fn("NameSilo.contacts.get")(function* (domain) {
            const ids = yield* account.contactIdsOf(domain);
            const known = yield* Effect.forEach(Array.dedupe(Record.values(ids)), account.profile);
            const inRole = (role: Registrar.Role) =>
              Option.match(
                Array.findFirst(known, ({ id }) => id === ids[roleNames[role]]),
                {
                  onNone: () => Failure.refused(`NameSilo does not tell the contact ${role}.`),
                  onSome: ({ fields }) =>
                    Effect.succeed(
                      Registrar.recordedOf({
                        givenName: fields.fn,
                        familyName: fields.ln,
                        organization: fields.cp,
                        email: fields.em,
                        phone: fields.ph,
                        street: fields.ad,
                        streetMore: fields.ad2,
                        city: fields.cy,
                        state: fields.st,
                        postcode: fields.zp,
                        country: fields.ct,
                      }),
                    ),
                },
              );
            return yield* Effect.all({
              registrant: inRole("registrant"),
              admin: inRole("admin"),
              tech: inRole("tech"),
              billing: inRole("billing"),
            });
          }),
          set: (domain, contacts: Registrar.Contacts, values) =>
            Effect.flatMap(
              account.identify(Record.map(contacts, fieldsOf), Registrar.Attributes.toldOf(attributes, domain, values)),
              (ids) => account.associate(domain, ids),
            ),
        },
        verification: {
          get: Effect.fn("NameSilo.verification.get")(function* (domain) {
            const { email_verification_required: isRequired } = yield* Effect.flatMap(
              run("getDomainInfo", { domain }),
              only(Verifiable),
            );
            // Nothing tells whether somebody still has to agree to a new registrant.
            if (isRequired === "Yes") return { isVerified: false, isChanging: false };
            const { fields } = yield* registrantOf(domain);
            const email = String.toLowerCase(fields.em);
            const known = yield* Effect.flatMap(
              run("registrantVerificationStatus", { email }),
              several(VerifiedAddress, ["email"]),
            );
            const isVerified = Array.some(
              known,
              ({ email_address, verified }) => String.toLowerCase(email_address) === email && verified === "Yes",
            );
            return { isVerified: isVerified || null, isChanging: false };
          }),
          resend: (domain) =>
            Effect.flatMap(registrantOf(domain), ({ fields }) =>
              Effect.asVoid(run("emailVerification", { email: fields.em })),
            ),
        },
        records: {
          get: Effect.fn("NameSilo.records.get")(function* (domain) {
            const { nameservers } = yield* details(domain);
            const kept = yield* recordsOf(domain);
            return {
              isServed: isServedBy(nameservers),
              records: Array.getSomes(Array.map(kept, Struct.get("record"))),
              others: pipe(
                Array.filter(kept, ({ record }) => Option.isNone(record)),
                Array.map(({ line }) => line),
              ),
            };
          }),
          set: Effect.fn("NameSilo.records.set")(function* (domain, records: ReadonlyArray<Registrar.ZoneRecord>) {
            // Asked for before anything changes, as one of them may be refused.
            const wanted = yield* Effect.forEach(records, (record) =>
              Effect.map(parametersOf(record), (parameters) => ({ record, parameters })),
            );
            const { added, changed, inTheWay, left } = planOf(yield* recordsOf(domain), wanted);
            const remove = Effect.forEach(({ id }: Known) => run("dnsDeleteRecord", { domain, rrid: id }));
            yield* Effect.forEach(changed, ({ id, parameters }) =>
              run("dnsUpdateRecord", { domain, rrid: id, ...parameters }),
            );
            yield* remove(inTheWay);
            yield* Effect.forEach(added, ({ parameters, record }) =>
              run("dnsAddRecord", { domain, rrtype: record._tag, ...parameters }),
            );
            yield* remove(left);
          }),
        },
        forwards: {
          get: (domain) =>
            Effect.map(Effect.all([details(domain), forwardsOf(domain)]), ([{ nameservers }, forwards]) => ({
              isServed: isServedBy(nameservers),
              forwards,
            })),
          set: Effect.fn("NameSilo.forwards.set")(function* (domain, forwards) {
            const wanted = mailboxesOf(forwards);
            yield* Effect.forEach(wanted, (mailbox) =>
              targetsOf(forwards, mailbox).length > mostTargets
                ? Failure.refused(`NameSilo forwards the mail for ${mailbox} to ${mostTargets} addresses at most.`)
                : Effect.void,
            );
            const present = yield* forwardsOf(domain);
            yield* Effect.forEach(wanted, (mailbox) => {
              const targets = targetsOf(forwards, mailbox);
              return Registrar.haveSame(targets, targetsOf(present, mailbox))
                ? Effect.void
                : run("configureEmailForward", { domain, email: mailbox, ...numbered("forward", targets) });
            });
            yield* Effect.forEach(Array.difference(mailboxesOf(present), wanted), (mailbox) =>
              run("deleteEmailForward", { domain, email: mailbox }),
            );
          }),
        },
        idProtection: (domain, isOn) => Effect.asVoid(run(isOn ? "addPrivacy" : "removePrivacy", { domain })),
        hosts: {
          list: (domain) =>
            Effect.map(
              hostsOf(domain),
              Array.filter(({ addresses }) => Array.isReadonlyArrayNonEmpty(addresses)),
            ),
          put: Effect.fn("NameSilo.hosts.put")(function* (domain, { addresses, name }) {
            const present = Array.findFirst(yield* hostsOf(domain), (one) => one.name === name);
            const wanted = { domain, new_host: before(domain, name), ...numbered("ip", addresses) };
            if (Option.isNone(present)) {
              yield* run("addRegisteredNameServer", wanted);
            } else if (!Registrar.haveSame(present.value.addresses, addresses)) {
              yield* run("modifyRegisteredNameServer", { ...wanted, current_host: wanted.new_host });
            }
          }),
          remove: Effect.fn("NameSilo.hosts.remove")(function* (domain, host) {
            const present = yield* hostsOf(domain);
            if (!Array.some(present, ({ name }) => name === host)) return;
            yield* run("deleteRegisteredNameServer", { domain, current_host: before(domain, host) });
          }),
        },
        signing: {
          list: keysOf,
          add: (domain, key) => Effect.asVoid(run("dnsSecAddRecord", { domain, ...toldOf(key) })),
          remove: (domain, key) => Effect.asVoid(run("dnsSecDeleteRecord", { domain, ...toldOf(key) })),
        },
        inventory: Registrar.everyPage((page) =>
          Effect.gen(function* () {
            const answer = yield* run("listDomains", { page, pageSize: mostDomains });
            const some = yield* several(Owned, ["domains", "domain"])(answer);
            const [pages] = yield* several(Pages, ["pager"])(answer);
            return {
              // The list does not say which are locked.
              some: Array.map(some, ({ expires = null, text }) => ({ name: text, expiresOn: expires, isLocked: null })),
              total: pages?.total,
            };
          }),
        ),
        prices: Effect.map(Effect.flatMap(run("getPrices", {}), several(Price, ["*"])), (prices) =>
          pipe(
            Array.map(prices, ({ name, registration, renew, transfer }) => ({
              extension: name,
              register: costOf(registration),
              transfer: costOf(transfer),
              renew: costOf(renew),
              // The list does not have it.
              restore: null,
            })),
            // The reply has its code and its detail beside the extensions.
            Array.filter(({ register, renew, transfer }) => (register ?? renew ?? transfer) !== null),
          ),
        ),
      };
    }),
});
