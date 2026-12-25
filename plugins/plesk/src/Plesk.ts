/**
 * Plesk, through its XML API. An account is a customer of its own with one
 * subscription, which the API calls a webspace, or else a reseller with a
 * reseller plan. Each carries the ID of the service as its external ID, by
 * which it is found again.
 *
 * Plesk checks requests against a schema in which the order of the elements
 * counts, so they are written here in that order.
 */
import { type Domain, Xml as Elements, Failure, Http, Panel, Setting } from "@nmnmcc/wsctl/plugin";
import { Array, Effect, Option, pipe, Predicate, Record, Redacted, Schema, String, Struct } from "effect";
import { Base64, type Xml } from "effect/encoding";
import { HttpClientRequest } from "effect/http";

/** A reseller is made without a website, so a product cannot say its address. */
const unaddressedReseller = Schema.makeFilter(
  ({ ip, reseller }: { readonly ip: string; readonly reseller: boolean }) =>
    !reseller || ip === "" || { path: ["ip"], issue: "no IP address for a reseller" },
  { expected: "no IP address for a reseller", problem: { _tag: "Unknown" } },
);

const Settings = Schema.Struct({ plan: Setting.Line, ip: Setting.OptionalLine, reseller: Setting.Flag }).check(
  unaddressedReseller,
);

const locales: Readonly<Record<Domain.Language, string>> = {
  en: "en-US",
  "zh-Hans": "zh-CN",
  "zh-Hant": "zh-TW",
  ja: "ja-JP",
  de: "de-DE",
  fr: "fr-FR",
  "pt-BR": "pt-BR",
};
const spoken = Struct.keys(locales);

const active = "0";
const beingSaved = "4";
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

/** An element for each text that is not empty. */
const texts = (values: Readonly<Record<string, string>>): ReadonlyArray<Xml.Element> =>
  pipe(
    Record.toEntries(values),
    Array.filter(([, text]) => String.isNonEmpty(text)),
    Array.map(([name, text]) => Elements.element(name, text)),
  );

const property = (name: string, value: string): Xml.Element => Elements.element("property", ...texts({ name, value }));

/** What an operation is done to. A filter without a rule would mean everything on the server. */
const having = (rule: "external-id" | "id" | "login" | "name", value: string): Xml.Element =>
  Elements.element("filter", Elements.element(rule, value));

/** Everything of a kind: a filter without a rule, but for resellers, which have a rule for it. */
const everything = (operator: string): Xml.Element =>
  operator === "reseller" ? Elements.element("filter", Elements.element("all")) : Elements.element("filter");

/** Where Plesk keeps the general information of a reseller, and of all others. */
const generalOf = (operator: string): string => (operator === "reseller" ? "gen-info" : "gen_info");

const written = (packet: Xml.Element): Effect.Effect<string, Failure.ModuleError> =>
  Effect.catchTag(Elements.write(packet), "XmlError", () =>
    Failure.refused("The account has characters that Plesk cannot be told."),
  );

/** The outcomes in a packet. What is wrong with the request as a whole is said in `system`. */
const outcomesIn = (packet: Xml.Element): ReadonlyArray<Xml.Element> =>
  Array.flatMap(Elements.elementsIn(packet), (operator) =>
    operator.name === "system"
      ? [operator]
      : Array.filter(
          Array.flatMap(Elements.elementsIn(operator), Elements.elementsIn),
          ({ name }) => name === "result",
        ),
  );

const nonsense = Failure.unreachable("The answer makes no sense.");

const answered = ({ text }: Http.Answer) =>
  Elements.elementsAt(["packet"], text).pipe(
    Effect.map(Array.head),
    Effect.flatMap(Effect.fromOption),
    Effect.map(outcomesIn),
    Effect.catch(() => nonsense),
  );

const understood = (outcomes: ReadonlyArray<Xml.Element>): Effect.Effect<typeof Outcomes.Type, Failure.ModuleError> =>
  Effect.catch(Schema.decodeUnknownEffect(Outcomes)(Array.map(outcomes, Elements.contentOf)), () => nonsense);

const explain = ({ errcode, errtext }: typeof Failed.Type) => Failure.refused(`${errtext} (error ${errcode})`);

const connect = (http: Http.Http["Service"], server: Panel.Reached) => {
  const { base, client } = Panel.endpoint(http, server);
  const secret = Redacted.value(server.secret);
  const credentials = String.isEmpty(server.username)
    ? { KEY: secret }
    : { HTTP_AUTH_LOGIN: server.username, HTTP_AUTH_PASSWD: secret };

  const send = Effect.fn("Plesk.send")(function* (operator: string, operation: Xml.Element) {
    const packet = yield* written(Elements.element("packet", Elements.element(operator, operation)));
    const answer = yield* Http.exchange(
      client,
      HttpClientRequest.post(`${base}/enterprise/control/agent.php`).pipe(
        HttpClientRequest.setHeaders(credentials),
        HttpClientRequest.bodyText(packet, "text/xml; charset=utf-8"),
      ),
    );
    return Http.isSuccess(answer)
      ? yield* answered(answer)
      : yield* Failure.unreachable(`Plesk answered with status ${answer.status}.`);
  });

  /** Does something, and tells what came of it for each thing it was done to. */
  const run = (operator: string, operation: Xml.Element) => Effect.flatMap(send(operator, operation), understood);

  /** What a filter finds. Without anything there is one answer that names none. */
  const list = Effect.fn("Plesk.list")(function* (
    operator: string,
    filter: Xml.Element,
    ...wanted: ReadonlyArray<Xml.Element>
  ) {
    const results = yield* send(operator, Elements.element("get", filter, ...wanted));
    const outcomes = yield* understood(results);
    return yield* Effect.map(
      Effect.forEach(Array.zip(results, outcomes), ([result, outcome]) => {
        if (outcome.status === "ok") return Effect.succeed(outcome.id === undefined ? [] : [result]);
        return outcome.errcode === doesNotExist ? Effect.succeed([]) : explain(outcome);
      }),
      Array.flatten,
    );
  });

  /** Everything of one kind on the server. */
  const all = (operator: string, ...wanted: ReadonlyArray<Xml.Element>) =>
    list(operator, everything(operator), ...wanted);

  /** Does something to a single thing. */
  const one = Effect.fn("Plesk.one")(function* (operator: string, operation: Xml.Element) {
    const [outcome, ...others] = yield* run(operator, operation);
    if (outcome === undefined || others.length > 0)
      return yield* Failure.unreachable("Plesk does not say what came of it.");
    return outcome.status === "ok" ? outcome : yield* explain(outcome);
  });

  const find = (operator: string, service: Domain.ServiceId) =>
    run(
      operator,
      Elements.element(
        "get",
        having("external-id", service),
        Elements.element("dataset", Elements.element(generalOf(operator))),
      ),
    ).pipe(
      Effect.map(
        Array.findFirst((outcome) => Option.fromUndefinedOr(outcome.status === "ok" ? outcome.id : undefined)),
      ),
    );

  /**
   * Adds something for a service and tells its ID. If Plesk refuses, an
   * earlier attempt may have added it already, whose answer got lost.
   */
  const add = (operator: string, operation: Xml.Element, service: Domain.ServiceId) =>
    one(operator, operation).pipe(
      Effect.flatMap(({ id }) =>
        id === undefined
          ? Failure.unreachable("Plesk does not say which ID it gave.")
          : Effect.succeed({ id, isNew: true }),
      ),
      Effect.catchIf(Failure.isRefusal, (refusal) =>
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
      run(operator, Elements.element("del", filter)),
      Effect.forEach(
        (outcome) => (outcome.status === "ok" || outcome.errcode === doesNotExist ? Effect.void : explain(outcome)),
        { discard: true },
      ),
    );

  /** The name of a language, or nothing if the administrator of Plesk does not offer it. */
  const localeOf = (language: Domain.Language) =>
    Effect.map(run("locale", Elements.element("get", having("id", locales[language]))), (outcomes) =>
      Array.some(outcomes, (outcome) => outcome.status === "ok" && outcome.info?.enabled === "true")
        ? locales[language]
        : "",
    );

  /** What Plesk answers about one thing, if it did what it was asked. */
  const read = Effect.fn("Plesk.read")(function* (operator: string, operation: Xml.Element) {
    const results = yield* send(operator, operation);
    const outcomes = yield* understood(results);
    yield* Effect.forEach(outcomes, (outcome) => (outcome.status === "ok" ? Effect.void : explain(outcome)), {
      discard: true,
    });
    return results;
  });

  return { add, all, find, list, localeOf, one, read, remove };
};

type Connection = ReturnType<typeof connect>;

/** The elements at a path within another one. */
const within = (parent: Xml.Element, ...path: ReadonlyArray<string>): ReadonlyArray<Xml.Element> =>
  Array.reduce(path, Array.of(parent), (parents: ReadonlyArray<Xml.Element>, name) =>
    Array.flatMap(parents, (one) => Array.filter(Elements.elementsIn(one), (child) => child.name === name)),
  );

/** The texts within an element by their names, such as everything in `gen_info`. What has elements within is left out. */
const textsAt = (parent: Xml.Element, ...path: ReadonlyArray<string>): Readonly<Record<string, string>> =>
  Record.fromEntries(
    Array.flatMap(Array.take(within(parent, ...path), 1), (found) =>
      Array.flatMap(Elements.elementsIn(found), (child) => {
        const content = Elements.contentOf(child);
        return Predicate.isString(content) ? [[child.name, content] as const] : [];
      }),
    ),
  );

/** What a service plan allows. Plesk writes -1 where there is no limit, and sizes in bytes. */
const packageOf = (plan: Xml.Element): Panel.Package => {
  const limits = new Map(
    Array.map(within(plan, "limits", "limit"), (one) => {
      const { name = "", value = "" } = textsAt(one);
      return [name, Option.getOrUndefined(Schema.decodeOption(Schema.FiniteFromString)(value))] as const;
    }),
  );
  const most = (name: string, unit = 1) => {
    const limit = limits.get(name);
    return limit === undefined ? undefined : limit < 0 ? null : Math.round(limit / unit);
  };
  return {
    name: textsAt(plan)["name"] ?? "",
    limits: {
      disk: most("disk_space", 1024 * 1024),
      traffic: most("max_traffic", 1024 * 1024),
      websites: most("max_site"),
      mailboxes: most("max_box"),
      databases: most("max_db"),
    },
  };
};

/** The user of the system that a subscription belongs to. */
const userOf = (webspace: Xml.Element): string | undefined => {
  const properties = Array.map(within(webspace, "data", "hosting", "vrt_hst", "property"), (one) => textsAt(one));
  return Array.findFirst(properties, ({ name }) => name === "ftp_login").pipe(
    Option.map(({ value = "" }) => value),
    Option.getOrUndefined,
  );
};

const isOneOf =
  (...names: ReadonlyArray<string>) =>
  (name: string) =>
    Array.contains(names, name);

/** The resellers of a server. Its administrator manages them, and anyone else may be refused the list. */
const resellersOf = Effect.fn("Plesk.resellers")(function* ({ all }: Connection, server: Panel.Reached) {
  const resellers = yield* Effect.catchIf(
    all("reseller", Elements.element("dataset", Elements.element("gen-info"))),
    Failure.isRefusal,
    () => Effect.succeed([]),
  );
  return pipe(
    resellers,
    Array.map((reseller): Panel.Listed => {
      const { id = "" } = textsAt(reseller);
      const info = textsAt(reseller, "data", "gen-info");
      return {
        id: `reseller-${id}`,
        username: info["login"] ?? "",
        domain: null,
        name: info["pname"] ?? "",
        company: info["cname"] ?? "",
        email: Panel.emailIn(info["email"] ?? ""),
        // A product that wsctl made from the plan of a reseller would make subscriptions.
        plan: "",
        ip: "",
        suspended: !isOneOf(active, beingSaved)(info["status"] ?? active),
        since: Panel.dayIn(info["cr-date"] ?? ""),
        reseller: null,
        data: { resellerId: id },
      };
    }),
    // A reseller that wsctl signs in as is no account of its own.
    Array.filter(({ username }) => username !== server.username),
  );
});

const accountsOf = Effect.fn("Plesk.accounts")(function* (http: Http.Http["Service"], server: Panel.Reached) {
  const connection = connect(http, server);
  const { all } = connection;
  const generally = Elements.element("gen_info");
  const [customers, webspaces, plans, resellers] = yield* Effect.all(
    [
      all("customer", Elements.element("dataset", generally)),
      all(
        "webspace",
        Elements.element("dataset", generally, Elements.element("hosting"), Elements.element("subscriptions")),
      ),
      all("service-plan", Elements.element("owner-all")),
      resellersOf(connection, server),
    ],
    { concurrency: "unbounded" },
  );
  const ownerOf = new Map(
    Array.map(customers, (customer) => [textsAt(customer)["id"], textsAt(customer, "data", "gen_info")] as const),
  );
  const planOf = new Map(Array.map(plans, (plan) => [textsAt(plan)["guid"], textsAt(plan)["name"]] as const));
  // The administrator, and whoever wsctl signs in as, have their customers themselves.
  const isOurs = isOneOf("", "admin", server.username);
  const subscriptions = Array.map(webspaces, (webspace): Panel.Listed => {
    const { id = "" } = textsAt(webspace);
    const info = textsAt(webspace, "data", "gen_info");
    const owner = ownerOf.get(info["owner-id"]) ?? {};
    const provider = owner["owner-login"] ?? info["owner-login"] ?? "";
    const plan = Array.findFirst(
      within(webspace, "data", "subscriptions", "subscription", "plan"),
      // Those that were added to it are none of these.
      (one) => Option.fromUndefinedOr(planOf.get(textsAt(one)["plan-guid"])),
    );
    return {
      id,
      username: userOf(webspace) ?? owner["login"] ?? "",
      domain: Panel.hostIn(info["ascii-name"] ?? info["name"] ?? ""),
      name: owner["pname"] ?? "",
      company: owner["cname"] ?? "",
      email: Panel.emailIn(owner["email"] ?? ""),
      plan: Option.getOrElse(plan, () => ""),
      ip: info["dns_ip_address"] ?? "",
      suspended: !isOneOf(active, beingSaved)(info["status"] ?? active),
      since: Panel.dayIn(info["cr_date"] ?? ""),
      reseller: isOurs(provider) ? null : provider,
      data: { webspaceId: id },
    };
  });
  return Array.appendAll(subscriptions, resellers);
});

/**
 * The add-on plans that the options of an account name, each under a name that
 * begins with `addon`. Where no option is about them, they are left as they are.
 */
const addonsOf = ({ options }: Panel.Account): Option.Option<ReadonlyArray<string>> => {
  const given = Array.filter(Record.toEntries(options), ([name]) => String.startsWith(Panel.addonPrefix)(name));
  return Array.isReadonlyArrayEmpty(given)
    ? Option.none()
    : Option.some(
        Array.dedupe(
          Array.filter(
            Array.map(given, ([, value]) => value),
            String.isNonEmpty,
          ),
        ),
      );
};

/**
 * The subscription of a service, if there is one. One that wsctl did not create is known by its domain and its user,
 * as that of the domain alone may be someone else's.
 */
const webspaceFor = Effect.fn("Plesk.webspaceFor")(function* (
  { list }: Connection,
  { data: { webspaceId }, domain, username }: Panel.Account,
) {
  if (webspaceId !== undefined) return Option.some(having("id", webspaceId));
  if (domain === null) return yield* Failure.refused("The service has neither a subscription nor a domain.");
  const found = yield* list(
    "webspace",
    having("name", domain),
    Elements.element("dataset", Elements.element("hosting")),
  );
  return Array.findFirst(found, (webspace) => {
    const { id } = textsAt(webspace);
    return id !== undefined && userOf(webspace) === username ? Option.some(having("id", id)) : Option.none();
  });
});

/**
 * The customer that was created for a service, if wsctl did that. Any other
 * customer may have more than this one subscription, and is left alone.
 */
const customerOf = ({ data: { customerId } }: Panel.Account): ReadonlyArray<Xml.Element> =>
  customerId === undefined ? [] : [having("id", customerId)];

/** Nothing, if the options of a reseller name no add-on plans. */
const withoutAddons = (account: Panel.Account) =>
  Option.exists(addonsOf(account), Array.isReadonlyArrayNonEmpty)
    ? Failure.unsupported("Plesk gives add-on plans only to the subscriptions of websites.")
    : Effect.void;

/** The reseller of a service. One that wsctl did not create is known by its login. */
const resellerOf = ({ data: { resellerId }, username }: Panel.Account): Xml.Element =>
  resellerId === undefined ? having("login", username) : having("id", resellerId);

/**
 * Accounts of resellers, each with the reseller plan of its product. A reseller
 * is made without a website, and so needs neither a domain nor an address.
 */
const resellers = (
  { add, find, localeOf, one, remove }: Connection,
  planOf: (account: Panel.Account) => string,
): Panel.Opened<never> => {
  const setGeneral = Effect.fn("Plesk.setReseller")(function* (
    account: Panel.Account,
    ...values: ReadonlyArray<Xml.Element>
  ) {
    yield* one(
      "reseller",
      Elements.element("set", resellerOf(account), Elements.element("values", Elements.element("gen-info", ...values))),
    );
  });
  return {
    earlier: ({ id, username }) =>
      Effect.map(
        find("reseller", id),
        Option.map((resellerId) => ({ username, data: { resellerId } })),
      ),
    create: Effect.fn("Plesk.createReseller")(function* (account) {
      const { id, owner, username } = account;
      yield* withoutAddons(account);
      const reseller = yield* add(
        "reseller",
        Elements.element(
          "add",
          Elements.element(
            "gen-info",
            ...texts({
              cname: owner.company,
              pname: owner.name || username,
              login: username,
              passwd: Redacted.value(account.password),
              email: owner.email,
              country: owner.country ?? "",
              locale: yield* localeOf(owner.language),
              "external-id": id,
            }),
          ),
          Elements.element("plan-name", planOf(account)),
        ),
        id,
      );
      return { username, data: { resellerId: reseller.id } };
    }),
    // There is no place for the reason.
    suspend: (account) => setGeneral(account, Elements.element("status", disabledByAdministrator)),
    unsuspend: (account) => setGeneral(account, Elements.element("status", active)),
    terminate: (account) => remove("reseller", resellerOf(account)),
    change: Effect.fn("Plesk.changeResellerPlan")(function* (account) {
      yield* withoutAddons(account);
      const { guid } = yield* one("reseller-plan", Elements.element("get", having("name", planOf(account))));
      yield* guid === undefined
        ? Failure.unreachable("Plesk does not say which plan it is.")
        : one(
            "reseller",
            Elements.element("switch-subscription", resellerOf(account), Elements.element("plan-guid", guid)),
          );
    }),
    setPassword: (account) => setGeneral(account, Elements.element("passwd", Redacted.value(account.password))),
  };
};

/** Whose a secret key is, as Plesk tells of its keys. */
const ownerOfKey = Effect.fn("Plesk.ownerOfKey")(function* ({ read }: Connection, key: Redacted.Redacted) {
  const results = yield* read(
    "secret_key",
    Elements.element("get_info", Elements.element("filter", Elements.element("key", Redacted.value(key)))),
  );
  const login = Array.findFirst(results, (result) => Record.get(textsAt(result, "key_info"), "login"));
  return Option.isSome(login) ? login.value : yield* Failure.unreachable("Plesk does not say whose the secret key is.");
});

/**
 * A session of the user of wsctl, and the address that enters it once. Of
 * what Plesk may be told about the session, it demands only the address of
 * whoever asked, written in Base64.
 */
const signInOf = Effect.fn("Plesk.signIn")(function* (
  http: Http.Http["Service"],
  server: Panel.Reached,
  address: string,
) {
  const connection = connect(http, server);
  const login = String.isNonEmpty(server.username) ? server.username : yield* ownerOfKey(connection, server.secret);
  const { id } = yield* connection.one(
    "server",
    Elements.element(
      "create_session",
      Elements.element("login", login),
      Elements.element("data", Elements.element("user_ip", Base64.encode(address)), Elements.element("source_server")),
    ),
  );
  if (id === undefined) return yield* Failure.unreachable("Plesk does not say which session it made.");
  const url = new URL("/enterprise/rsession_init.php", Panel.endpoint(http, server).base);
  url.searchParams.set("PLESKSESSID", id);
  return url;
});

export const plesk = Panel.make({
  settings: Settings,
  access: ["user", "key"],
  port: 8443,
  // The name is also that of a user of the system.
  usernameLength: 16,
  plan: "plan",
  languages: spoken,
  options: ["plan", Panel.addonPrefix],
  driver: Effect.map(Http.Http, (http) => ({
    test: (server) =>
      Effect.asVoid(connect(http, server).one("server", Elements.element("get", Elements.element("gen_info")))),
    accounts: (server) => accountsOf(http, server),
    // Without saying whose, they are those of whoever asks: a reseller has plans of its own.
    packages: (server) => Effect.map(connect(http, server).all("service-plan"), Array.map(packageOf)),
    signIn: (server, address) => signInOf(http, server, address),
    open: (server, settings) => {
      const connection = connect(http, server);
      const planOf = ({ options }: Panel.Account): string => options["plan"] || settings.plan;
      if (settings.reseller) return resellers(connection, planOf);
      const { add, all, find, localeOf, one, read, remove } = connection;
      const ip = settings.ip || server.ip;

      const webspaceOf = (account: Panel.Account) =>
        Effect.flatMap(
          webspaceFor(connection, account),
          Option.match({
            onNone: () => Failure.refused(`Plesk has no subscription of the user ${account.username} with the domain.`),
            onSome: Effect.succeed,
          }),
        );

      const change = Effect.fn("Plesk.change")(function* (
        account: Panel.Account,
        ...values: ReadonlyArray<Xml.Element>
      ) {
        yield* one(
          "webspace",
          Elements.element("set", yield* webspaceOf(account), Elements.element("values", ...values)),
        );
      });
      const setStatus = (account: Panel.Account, status: string) =>
        change(account, Elements.element("gen_setup", ...texts({ status })));

      /** Gives a subscription the add-on plans that the options name, and takes away the others. */
      const addOns = Effect.fn("Plesk.addOns")(function* (account: Panel.Account, webspace: Xml.Element) {
        const named = addonsOf(account);
        if (Option.isNone(named)) return;
        const plans = Array.map(yield* all("service-plan-addon"), (plan) => textsAt(plan));
        const guidOf = new Map(Array.map(plans, ({ guid = "", name = "" }) => [name, guid] as const));
        const isAddon = isOneOf(...Array.map(plans, ({ guid = "" }) => guid));
        const wanted = yield* Effect.forEach(named.value, (name) => {
          const guid = guidOf.get(name);
          return guid === undefined ? Failure.refused(`Plesk has no add-on plan ${name}.`) : Effect.succeed(guid);
        });
        const subscriptions = yield* read(
          "webspace",
          Elements.element("get", webspace, Elements.element("dataset", Elements.element("subscriptions"))),
        );
        const current = pipe(
          Array.flatMap(subscriptions, (result) => within(result, "data", "subscriptions", "subscription", "plan")),
          Array.map((plan) => textsAt(plan)["plan-guid"] ?? ""),
          Array.filter(isAddon),
        );
        const subscribe = (operation: string) => (guid: string) =>
          one("webspace", Elements.element(operation, webspace, Elements.element("plan-guid", guid)));
        yield* Effect.forEach(Array.difference(wanted, current), subscribe("add-subscription"), { discard: true });
        yield* Effect.forEach(Array.difference(current, wanted), subscribe("remove-subscription"), { discard: true });
      });

      return {
        // The customer may be there without the subscription.
        earlier: Effect.fn("Plesk.earlier")(function* ({ id, username }) {
          const customerId = Option.getOrUndefined(yield* find("customer", id));
          const webspaceId = Option.getOrUndefined(yield* find("webspace", id));
          const data = Record.filter({ customerId, webspaceId }, Predicate.isNotUndefined);
          return Record.isEmptyRecord(data) ? Option.none() : Option.some({ username, data });
        }),
        create: Effect.fn("Plesk.create")(function* (account) {
          const { domain, id, owner, username } = account;
          if (domain === null) return yield* Failure.refused("A subscription needs a domain.");
          if (ip === "") return yield* Failure.refused("Neither the product nor the server has an IP address.");
          const password = Redacted.value(account.password);
          const customer = yield* add(
            "customer",
            Elements.element(
              "add",
              Elements.element(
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
            Elements.element(
              "add",
              Elements.element(
                "gen_setup",
                ...texts({
                  name: domain,
                  "owner-id": customer.id,
                  htype: "vrt_hst",
                  ip_address: ip,
                  "external-id": id,
                }),
              ),
              Elements.element(
                "hosting",
                Elements.element(
                  "vrt_hst",
                  property("ftp_login", username),
                  property("ftp_password", password),
                  Elements.element("ip_address", ip),
                ),
              ),
              Elements.element("plan-name", planOf(account)),
            ),
            id,
          ).pipe(
            // A customer without a subscription is of no use. Should it stay
            // nevertheless, the next attempt takes it.
            Effect.tapError((error) =>
              Failure.isRefusal(error) && customer.isNew
                ? Effect.ignore(remove("customer", having("id", customer.id)))
                : Effect.void,
            ),
          );
          yield* addOns(account, having("id", webspace.id));
          return { username, data: { customerId: customer.id, webspaceId: webspace.id } };
        }),
        // There is no place for the reason.
        suspend: (account) => setStatus(account, disabledByAdministrator),
        unsuspend: (account) => setStatus(account, active),
        terminate: Effect.fn("Plesk.terminate")(function* (account) {
          const webspace = yield* webspaceFor(connection, account);
          yield* Effect.forEach(Option.toArray(webspace), (found) => remove("webspace", found), { discard: true });
          yield* Effect.forEach(customerOf(account), (customer) => remove("customer", customer), { discard: true });
        }),
        change: Effect.fn("Plesk.changePlan")(function* (account) {
          const webspace = yield* webspaceOf(account);
          const { guid } = yield* one("service-plan", Elements.element("get", having("name", planOf(account))));
          yield* guid === undefined
            ? Failure.unreachable("Plesk does not say which plan it is.")
            : one("webspace", Elements.element("switch-subscription", webspace, Elements.element("plan-guid", guid)));
          yield* addOns(account, webspace);
        }),
        setPassword: Effect.fn("Plesk.setPassword")(function* (account) {
          const password = Redacted.value(account.password);
          yield* change(
            account,
            Elements.element("hosting", Elements.element("vrt_hst", property("ftp_password", password))),
          );
          yield* Effect.forEach(
            customerOf(account),
            (customer) =>
              one(
                "customer",
                Elements.element(
                  "set",
                  customer,
                  Elements.element("values", Elements.element("gen_info", Elements.element("passwd", password))),
                ),
              ),
            { discard: true },
          );
        }),
      };
    },
  })),
});
