import { NodeCrypto, NodeHttpClient } from "@effect/platform-node";
/**
 * Opens every page that a link leads to, as someone with a browser does, and
 * looks for what is wrong with any page: something missing or broken, what
 * people cannot use who do not see or have no mouse, what does not fit on a
 * small screen, and what does not keep to the design. Whoever adds a page has
 * it tested here once something links to it.
 */
import { assert } from "@effect/vitest";
import {
  Array,
  Context,
  Effect,
  Exit,
  HashMap,
  HashSet,
  Layer,
  Option,
  pipe,
  Predicate,
  Record,
  Ref,
  Schema,
  Semaphore,
  String,
} from "effect";
import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

import { CustomerRoute } from "#customer/routes";
import { lena, staffEmail } from "#demo/Sample";
import { CustomerId, ServerId } from "#domain/Ids";
import { ServiceEdit, StaffServiceView } from "#domain/Services";
import { Email } from "#domain/Text";
import { tokenOf } from "#server/mail/Subscribers";
import { Vault } from "#server/security/Vault";
import { StaffRoute } from "#staff/routes";

import { Installation, path } from "./installation.ts";
import {
  asked,
  browsers,
  cutOff,
  listenTo,
  narrow,
  obstacles,
  opened,
  signIn,
  strays,
  untrueFields,
  visitor,
  wide,
} from "./person.ts";

interface Route {
  readonly _tag: string;
  readonly params?: Readonly<Record<string, unknown>>;
  readonly search: Readonly<Record<string, unknown>>;
}
interface Side {
  readonly parse: (url: string) => Option.Option<Route>;
  readonly routes: Readonly<Record<string, unknown>>;
}

/** The path of a page on the host, below which the installation is. */
export const at = (page: string): string => `${path}${page}`;
CustomerRoute.setBase(path);
StaffRoute.setBase(path);

/**
 * Pages are the same if they differ in what they are about. A form for something new is another than one for a change,
 * and each section of the settings and each part of a record has a page of its own.
 */
const kindOf = ({ _tag, params: { part, section } = {}, search }: Route): string =>
  pipe(
    Record.toEntries(search),
    Array.filter(([, value]) => value !== undefined),
    Array.map(([name, value]) => (value === "new" ? `${name}=new` : name)),
    (names) => Array.join([...Array.filter([section, part], Predicate.isString), ...names], "&"),
    (names) => (names === "" ? _tag : `${_tag}?${names}`),
  );

/** The heading of a page on which nothing is still to come. */
const heading = "body:not(:has(.loading)) h1";

/**
 * What changes something: to send a form, unless it only filters a list, to have something done, and to switch
 * something or tick it off, which acts at once outside a form.
 */
const changing = `main :is(${Array.join(
  [
    "form:not([method=get]) button[type=submit]",
    ".action button",
    ".actions > button",
    "button.menu-entry",
    ":is([role=switch], .with-box input):not(form *)",
  ],
  ", ",
)}):not(:disabled)`;

/** The links of a page to other pages of wsctl. */
const linksOn = (page: Page) =>
  Effect.map(
    asked(() =>
      page
        .locator("a[href^='/']:not([rel~=external])")
        // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
        .evaluateAll((all) => all.map((link) => link.getAttribute("href"))),
    ),
    Array.filter((link) => link !== null),
  );

/** Links to where the installation is not, although its own host has them: one that forgets the path that it is below. */
const astray = (page: Page) =>
  Effect.map(
    asked(() =>
      page.locator("a[href]").evaluateAll(
        (all, base) =>
          // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
          all.flatMap((link) => {
            const { origin, pathname } = new URL(link.getAttribute("href") ?? "", document.baseURI);
            // oxlint-disable-next-line effecttsgo/prefer-effect-string -- Neither does it have this.
            return origin === location.origin && !`${pathname}/`.startsWith(`${base}/`) ? [link.outerHTML] : [];
          }),
        path,
      ),
    ),
    Array.map((html) => `leads out of the installation: ${String.takeLeft(200)(html)}`),
  );

/** Looks at a page for everything that is wrong with it. */
export const look = Effect.fn("look")(function* (context: BrowserContext, address: string) {
  const page = yield* opened(context);
  const heard = listenTo(page);
  yield* asked(() => page.setViewportSize(wide));
  yield* asked(() => page.goto(address, { waitUntil: "networkidle" }));
  // Some pages lead to another one, which may take its time on a busy machine. One that never gets there says why it did not.
  const isThere = Exit.isSuccess(
    yield* Effect.exit(asked(() => page.locator(heading).first().waitFor({ state: "attached" }))),
  );
  const strange = yield* strays(page);
  const found = yield* obstacles(page);
  const links = yield* linksOn(page);
  const missing = yield* asked(() => page.locator("main [role=alert]").allInnerTexts());
  const offers = (yield* asked(() => page.locator(changing).count())) > 0;
  const cut = yield* cutOff(page);
  const lost = yield* astray(page);
  // From here on the page complains, as nothing that it sends arrives.
  const problems = [
    ...(isThere ? [] : ["is never all there"]),
    ...heard,
    ...strange,
    ...found,
    ...missing,
    ...cut,
    ...lost,
  ];
  return {
    links,
    problems: [...problems, ...(yield* untrueFields(page))],
    offers,
  };
}, Effect.scoped);

/** Where a page leads, without a look at it. */
const pass = Effect.fn("pass")(function* (context: BrowserContext, address: string) {
  const page = yield* opened(context);
  // What it shows is of no interest here.
  yield* asked(() => page.route(/\.(?:css|js|woff2|svg|png|webp)(?:\?|$)/u, (route) => route.abort()));
  yield* asked(() => page.goto(address));
  return { links: yield* linksOn(page), problems: [], offers: false };
}, Effect.scoped);

/** How long a walk may take. What hangs fails long before, on its own page. */
export const walking = 10 * 60_000;

/** Pages of one kind differ in what state their subject is in, so that more than one of them is worth a look. */
const ofEachKind = 2;

/** Follows the links from page to page, and looks at those that are wanted. The others only lead on. */
export const walk = (
  context: BrowserContext,
  side: Side,
  from: ReadonlyArray<string>,
  isWanted: (tag: string) => boolean = () => true,
) =>
  Effect.gen(function* () {
    const seen = yield* Ref.make(HashMap.empty<string, HashSet.HashSet<string>>());
    const problems = yield* Ref.make<ReadonlyArray<string>>([]);
    const offering = yield* Ref.make(HashMap.empty<string, string>());
    const isNew = (address: string) =>
      Option.match(side.parse(address), {
        onNone: () => Effect.succeedNone,
        onSome: (route) =>
          Ref.modify(seen, (kinds) => {
            const kind = kindOf(route);
            const known = Option.getOrElse(HashMap.get(kinds, kind), () => HashSet.empty<string>());
            return HashSet.has(known, address) || HashSet.size(known) === ofEachKind
              ? ([Option.none(), kinds] as const)
              : ([
                  Option.some({ address, tag: route._tag }),
                  HashMap.set(kinds, kind, HashSet.add(known, address)),
                ] as const);
          }),
      });
    // Only so many pages are open at once, however many lead on from one another: a page that waits its turn has its
    // time to load still before it.
    const turns = yield* Semaphore.make(4);
    const visit = (
      { address, tag }: { readonly address: string; readonly tag: string },
      before: string,
    ): Effect.Effect<void> =>
      Effect.gen(function* () {
        const found = yield* turns.withPermits(1)(isWanted(tag) ? look(context, address) : pass(context, address));
        yield* Ref.update(problems, Array.appendAll(Array.map(found.problems, (problem) => `${address}: ${problem}`)));
        if (found.offers) yield* Ref.update(offering, HashMap.set(tag, `${tag}: ${address}, from ${before}`));
        yield* visitAll(found.links, address);
      });
    const visitAll = (addresses: ReadonlyArray<string>, before: string) =>
      Effect.flatMap(Effect.map(Effect.forEach(addresses, isNew), Array.getSomes), (unseen) =>
        Effect.forEach(unseen, (one) => visit(one, before), { concurrency: "unbounded", discard: true }),
      );
    yield* visitAll(from, "the beginning");
    const tags = HashSet.fromIterable(
      Array.map(Array.fromIterable(HashMap.keys(yield* Ref.get(seen))), (kind) =>
        Array.headNonEmpty(String.split(kind, "?")),
      ),
    );
    return {
      problems: yield* Ref.get(problems),
      /** The pages on which something can be changed, each with where that was, and which page led there. */
      offering: yield* Ref.get(offering),
      unseen: Array.filter(Record.keys(side.routes), (tag) => isWanted(tag) && !HashSet.has(tags, tag)),
    };
  });

/** Staff at work, for all who need nothing but to be signed in, as nobody may sign in as often as there are tests. */
export class Office extends Context.Service<Office, BrowserContext>()("wsctl/test/Office") {
  static readonly layer = Layer.effect(
    this,
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", staffEmail);
      return context;
    }),
  );
}

const Affiliate = Schema.Struct({ code: Schema.String });

/** The affiliate whom the sample has. */
export const affiliateOf = Effect.fn("affiliateOf")(function* (browser: Browser, url: string) {
  const context = yield* visitor(browser, { baseURL: url, locale: "en" });
  yield* signIn(context, url, "customer", lena);
  const response = yield* asked(() => context.request.get(at("/api/affiliate")));
  return yield* Schema.decodeUnknownEffect(Affiliate)(yield* asked(() => response.json()));
});

const Found = Schema.Struct({ entries: Schema.Array(Schema.Struct({ id: Schema.String })) });

/** Somebody who has just made an account and has nothing in it yet. Answers the address to sign in with. */
export const newcomer = Effect.fnUntraced(function* (name: string) {
  const { signUp } = yield* Installation;
  const email = `${String.toLowerCase(name)}@example.com`;
  yield* signUp({
    name,
    company: "",
    email,
    phone: null,
    taxId: "",
    language: "en",
    currency: "EUR",
    timeZone: null,
    marketing: "none",
    answers: {},
    address: {
      country: "DE",
      area: "",
      locality: "Berlin",
      district: "",
      postcode: "10115",
      sortingCode: "",
      lines: ["Invalidenstraße 1"],
    },
  });
  return email;
});

/** The first that staff find in a list. */
export const firstOf = Effect.fn("firstOf")(function* (staff: BrowserContext, list: string) {
  const found = yield* asked(() => staff.request.get(at(`/api/staff/${list}`)));
  const { entries } = yield* Schema.decodeUnknownEffect(Found)(yield* asked(() => found.json()));
  return yield* Effect.fromOption(Array.head(entries));
});

/** Where the link of a mail with news leads that went to an address. Nobody can read one here, so it is made as wsctl makes it. */
export const newsOf = Effect.fn("newsOf")(function* (address: string) {
  const { id } = yield* firstOf(yield* Office, `customers?search=${address}`);
  const subscriber = { _tag: "Customer", id: CustomerId.make(id), email: Email.make(address) } as const;
  const vault = yield* Layer.build(Layer.provide(Vault.layer, NodeCrypto.layer));
  return at(`/unsubscribe/${yield* Effect.provideContext(tokenOf(subscriber), vault)}`);
});

const Servers = Schema.toCodecJson(Schema.Array(Schema.Struct({ id: ServerId, module: Schema.String })));

/**
 * The page of the server that the sample customer has ordered. No panel of machines answers here, so staff say that it is
 * at theirs already.
 */
export const serverOf = Effect.fn("serverOf")(function* () {
  const staff = yield* Office;
  const { id } = yield* firstOf(staff, "services?search=vps1.toechter.example");
  const address = at(`/api/staff/services/${id}`);
  const found = yield* asked(() => staff.request.get(address));
  const service = yield* Schema.decodeUnknownEffect(Schema.toCodecJson(StaffServiceView))(
    yield* asked(() => found.json()),
  );
  const listed = yield* asked(() => staff.request.get(at("/api/staff/servers")));
  const servers = yield* Schema.decodeUnknownEffect(Servers)(yield* asked(() => listed.json()));
  const { id: serverId } = yield* Effect.fromOption(Array.findFirst(servers, ({ module }) => module === "proxmox"));
  const data = yield* Schema.encodeEffect(Schema.toCodecJson(ServiceEdit))({
    ...service,
    serverId,
    username: "root",
    firstAmount: service.first.amount,
    status: "active",
  });
  const made = yield* asked(() => staff.request.put(address, { headers: { "sec-fetch-site": "same-origin" }, data }));
  assert.strictEqual(made.status(), 204, yield* asked(() => made.text()));
  return at(`/services/${id}`);
});

const firstUnpaid = Effect.fnUntraced(function* (customer: BrowserContext) {
  const found = yield* asked(() => customer.request.get(at("/api/invoices?status=unpaid")));
  const { entries } = yield* Schema.decodeUnknownEffect(Found)(yield* asked(() => found.json()));
  return yield* Effect.fromOption(Array.head(entries));
});

/** The page that says where the money for an unpaid invoice goes. The form to pay leads there, and no link. */
export const transferOf = Effect.fn("transferOf")(function* (customer: BrowserContext) {
  const { id } = yield* firstUnpaid(customer);
  return at(`/transfers/${id}/banktransfer`);
});

const Entry = Schema.Struct({ url: Schema.String });

/** A link with which somebody else pays an invoice of the sample customer. Nothing leads there but what they are sent. */
export const sharedOf = Effect.fn("sharedOf")(function* (browser: Browser, url: string) {
  const context = yield* visitor(browser, { baseURL: url, locale: "en" });
  yield* signIn(context, url, "customer", lena);
  const { id } = yield* firstUnpaid(context);
  const made = yield* asked(() =>
    context.request.post(at("/api/payment-links"), {
      headers: { "sec-fetch-site": "same-origin" },
      data: { invoices: [id], recipient: null, note: "Thank you!", days: 14, language: "en", isEnclosed: false },
    }),
  );
  return new URL((yield* Schema.decodeUnknownEffect(Entry)(yield* asked(() => made.json()))).url).pathname;
});

/** A link with which a program of the operator lets the sample customer in. It works once. */
export const entryOf = Effect.fn("entryOf")(function* () {
  const staff = yield* Office;
  const headers = { "sec-fetch-site": "same-origin" };
  // The operator has to let programs make them first.
  yield* asked(() => staff.request.put(at("/api/staff/settings/safeguards"), { headers, data: { entryLinks: true } }));
  const customer = yield* firstOf(staff, `customers?search=${lena}`);
  const made = yield* asked(() =>
    staff.request.post(at(`/api/staff/customers/${customer.id}/entry-links`), {
      headers,
      data: { to: "/invoices" },
    }),
  );
  const { pathname, search } = new URL((yield* Schema.decodeUnknownEffect(Entry)(yield* asked(() => made.json()))).url);
  return `${pathname}${search}`;
});

const Added = Schema.Struct({ clientId: Schema.String });

/** The page on which a customer allows an application, which staff add first, to learn who they are. */
export const consentOf = Effect.fn("consentOf")(function* (
  customer: BrowserContext,
  url: string,
  { address, name }: { readonly name: string; readonly address: string },
) {
  const staff = yield* Office;
  const back = `${address}/back`;
  const added = yield* asked(() =>
    staff.request.post(at("/api/staff/applications"), {
      headers: { "sec-fetch-site": "same-origin" },
      data: { name, address, returnAddresses: [back] },
    }),
  );
  const { clientId } = yield* Schema.decodeUnknownEffect(Added)(yield* asked(() => added.json()));
  const query = new URLSearchParams({
    client_id: clientId,
    redirect_uri: back,
    response_type: "code",
    scope: "openid",
  });
  const sent = yield* asked(() => customer.request.get(at(`/oauth/authorize?${query}`), { maxRedirects: 0 }));
  const { pathname, search } = new URL(sent.headers()["location"] ?? "", url);
  return `${pathname}${search}`;
});

/** Fills in the form of a page and sends it, which leads to another page. */
export const send = Effect.fn("send")(function* (
  page: Page,
  values: Readonly<Record<string, string>>,
  next: string | RegExp,
) {
  yield* Effect.forEach(Record.toEntries(values), ([name, value]) =>
    asked(() => page.locator(`main form [name="${name}"]`).fill(value)),
  );
  yield* asked(() => page.locator("main form button[type=submit]").click());
  yield* asked(() => page.waitForURL(next));
});

export const follow = Effect.fn("follow")(function* (page: Page, address: string) {
  yield* asked(() => page.locator(`main a[href="${address}"]`).first().click());
  yield* asked(() => page.waitForURL(`**${address}`));
});

export const boxOf = (part: Locator) =>
  Effect.flatMap(
    asked(() => part.boundingBox()),
    (box) => Effect.fromNullishOr(box),
  );

/** Puts a product with a domain into the cart, without which nothing leads to the checkout. */
export const fillCart = Effect.fn("fillCart")(function* (page: Page) {
  yield* follow(page, at("/store/web-hosting"));
  yield* follow(page, at("/store/web-hosting/starter"));
  yield* asked(() => page.locator("label", { has: page.locator('[name="domain.source"][value="own"]') }).click());
  yield* asked(() => page.locator('main form [name="domain.name"]').fill("flow.example"));
  // The other button leads to the checkout at once.
  yield* asked(() => page.locator("main .order-ways button[type=button]").click());
  yield* asked(() => page.locator(`dialog[open] a[href="${at("/checkout")}"]`).waitFor());
});

/** Goes on from the cart that is open in front of a page. */
export const checkOut = Effect.fn("checkOut")(function* (page: Page) {
  yield* asked(() => page.locator(`dialog[open] a[href="${at("/checkout")}"]`).click());
  yield* asked(() => page.waitForURL(`**${at("/checkout")}`));
});

/** An installation with the sample in it, and staff who are signed in. */
export const services = Office.layer.pipe(
  Layer.provideMerge(Installation.layer),
  Layer.provideMerge(Layer.merge(NodeHttpClient.layerNodeHttp, NodeCrypto.layer)),
);

/** Nothing stands in anybody's way and nothing is cut off, on a phone and on a large screen. */
export const looks = Effect.fnUntraced(function* (page: Page, problems: ReadonlyArray<string>) {
  for (const viewport of [narrow, wide]) {
    yield* asked(() => page.setViewportSize(viewport));
    assert.deepStrictEqual([...problems, ...(yield* obstacles(page)), ...(yield* cutOff(page))], [], page.url());
  }
});
