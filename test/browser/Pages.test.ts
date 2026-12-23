/**
 * Opens every page that a link leads to, as someone with a browser does, and
 * looks for what is wrong with any page: something missing or broken, what
 * people cannot use who do not see or have no mouse, and what does not fit on
 * a small screen. Whoever adds a page has it tested here once something links to it.
 */
import * as zlib from "node:zlib";

import { NodeHttpClient } from "@effect/platform-node";
import { assert, layer } from "@effect/vitest";
import {
  Array,
  Context,
  DateTime,
  Effect,
  Exit,
  HashMap,
  HashSet,
  Layer,
  Option,
  Order,
  pipe,
  Record,
  Redacted,
  Ref,
  Schema,
  Semaphore,
  String,
  Struct,
} from "effect";
import { Digest } from "effect/crypto";
import { HttpClient } from "effect/http";
import type { Browser, BrowserContext, Locator, Page } from "playwright-core";

import { CustomerRoute } from "#customer/routes";
import { given, open, password, signIn as enter } from "#demo/Browser";
import { hanako, joao, lena, staffEmail } from "#demo/Sample";
import { NetworkIssueInput } from "#domain/Content";
import { PasswordReset } from "#domain/Credentials";
import { looking } from "#domain/Permission";
import { AdminInput, RoleInput } from "#domain/Staff";
import { StaffRoute } from "#staff/routes";

import { Installation, path } from "./installation.ts";
import {
  asked,
  browsers,
  cutOff,
  isInSight,
  listenTo,
  narrow,
  obstacles,
  opened,
  settled,
  signIn,
  untrueStars,
  visitor,
  wide,
} from "./person.ts";

interface Route {
  readonly _tag: string;
  readonly search: Readonly<Record<string, unknown>>;
}
interface Side {
  readonly parse: (url: string) => Option.Option<Route>;
  readonly routes: Readonly<Record<string, unknown>>;
}

/** The path of a page on the host, below which the installation is. */
const at = (page: string) => `${path}${page}`;
CustomerRoute.setBase(path);
StaffRoute.setBase(path);

/** Pages are the same if they differ in what they are about. A form for something new is another than one for a change. */
const kindOf = ({ _tag, search }: Route): string =>
  pipe(
    Record.toEntries(search),
    Array.filter(([, value]) => value !== undefined),
    Array.map(([name, value]) => (value === "new" ? `${name}=new` : name)),
    Array.join("&"),
    (names) => (names === "" ? _tag : `${_tag}?${names}`),
  );

/** The heading of a page on which nothing is still to come. */
const heading = "body:not(:has(.loading)) h1";

const collator = new Intl.Collator("en");
const inEnglish = Order.make<string>((self, that) => {
  const result = collator.compare(self, that);
  return result < 0 ? -1 : result > 0 ? 1 : 0;
});

/** What changes something: to send a form, unless it only filters a list, and to have something done. */
const changing = "main :is(form:not([method=get]) button[type=submit], .action button):not(:disabled)";

const look = Effect.fn("look")(function* (context: BrowserContext, address: string) {
  const page = yield* opened(context);
  const heard = listenTo(page);
  yield* asked(() => page.setViewportSize(wide));
  yield* asked(() => page.goto(address, { waitUntil: "networkidle" }));
  // Some pages lead to another one, which may take its time on a busy machine. One that never gets there says why it did not.
  const isThere = Exit.isSuccess(
    yield* Effect.exit(asked(() => page.locator(heading).first().waitFor({ state: "attached" }))),
  );
  const found = yield* obstacles(page);
  const links = yield* asked(() =>
    page
      .locator("a[href^='/']:not([rel~=external])")
      // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
      .evaluateAll((all) => all.map((link) => link.getAttribute("href"))),
  );
  const missing = yield* asked(() => page.locator("main [role=alert]").allInnerTexts());
  const offers = (yield* asked(() => page.locator(changing).count())) > 0;
  const cut = yield* cutOff(page);
  // From here on the page complains, as nothing that it sends arrives.
  const problems = [...(isThere ? [] : ["is never all there"]), ...heard, ...found, ...missing, ...cut];
  return {
    links: Array.filter(links, (link) => link !== null),
    problems: [...problems, ...(yield* untrueStars(page))],
    offers,
  };
}, Effect.scoped);

/**
 * How long a walk through every kind of page may take. It grows with the pages, and a small machine took more than five
 * minutes for those of staff. What hangs fails long before, on its own page.
 */
const walking = 20 * 60_000;

/** Pages of one kind differ in what state their subject is in, so that more than one of them is worth a look. */
const ofEachKind = 2;

/** Follows the links from page to page. */
const walk = (context: BrowserContext, side: Side, from: ReadonlyArray<string>) =>
  Effect.gen(function* () {
    const seen = yield* Ref.make(HashMap.empty<string, HashSet.HashSet<string>>());
    const problems = yield* Ref.make<ReadonlyArray<string>>([]);
    const offering = yield* Ref.make(HashSet.empty<string>());
    const tagOf = (address: string) => Option.map(side.parse(address), Struct.get("_tag"));
    const isNew = (address: string) =>
      Option.match(side.parse(address), {
        onNone: () => Effect.succeed(false),
        onSome: (route) =>
          Ref.modify(seen, (kinds) => {
            const kind = kindOf(route);
            const known = Option.getOrElse(HashMap.get(kinds, kind), () => HashSet.empty<string>());
            return HashSet.has(known, address) || HashSet.size(known) === ofEachKind
              ? ([false, kinds] as const)
              : ([true, HashMap.set(kinds, kind, HashSet.add(known, address))] as const);
          }),
      });
    // Only so many pages are open at once, however many lead on from one another: a page that waits its turn has its
    // time to load still before it.
    const turns = yield* Semaphore.make(4);
    const visit = (address: string): Effect.Effect<void> =>
      Effect.gen(function* () {
        const found = yield* turns.withPermits(1)(look(context, address));
        yield* Ref.update(problems, Array.appendAll(Array.map(found.problems, (problem) => `${address}: ${problem}`)));
        if (found.offers) {
          yield* Ref.update(offering, (tags) =>
            HashSet.union(tags, HashSet.fromIterable(Option.toArray(tagOf(address)))),
          );
        }
        yield* visitAll(found.links);
      });
    const visitAll = (addresses: ReadonlyArray<string>) =>
      Effect.flatMap(Effect.filter(addresses, isNew), (unseen) =>
        Effect.forEach(unseen, visit, { concurrency: "unbounded", discard: true }),
      );
    yield* visitAll(from);
    const tags = HashSet.fromIterable(
      Array.map(Array.fromIterable(HashMap.keys(yield* Ref.get(seen))), (kind) =>
        Array.headNonEmpty(String.split(kind, "?")),
      ),
    );
    return {
      problems: yield* Ref.get(problems),
      /** The pages on which something can be changed. */
      offering: Array.sort(Array.fromIterable(yield* Ref.get(offering)), String.Order),
      unseen: Array.filter(Record.keys(side.routes), (tag) => !HashSet.has(tags, tag)),
    };
  });

/** Staff at work, for all who need nothing but to be signed in, as nobody may sign in as often as there are tests. */
class Office extends Context.Service<Office, BrowserContext>()("wsctl/test/Office") {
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
const affiliateOf = Effect.fn("affiliateOf")(function* (browser: Browser, url: string) {
  const context = yield* visitor(browser, { baseURL: url, locale: "en" });
  yield* signIn(context, url, "customer", lena);
  const response = yield* asked(() => context.request.get(at("/api/affiliate")));
  return yield* Schema.decodeUnknownEffect(Affiliate)(yield* asked(() => response.json()));
});

const Found = Schema.Struct({ entries: Schema.Array(Schema.Struct({ id: Schema.String })) });

/** The first that staff find in a list. */
const firstOf = Effect.fn("firstOf")(function* (staff: BrowserContext, list: string) {
  const found = yield* asked(() => staff.request.get(at(`/api/staff/${list}`)));
  const { entries } = yield* Schema.decodeUnknownEffect(Found)(yield* asked(() => found.json()));
  return yield* Effect.fromOption(Array.head(entries));
});

/** Where something ends, counted from the top of the window. */
const bottomOf = (what: Locator) =>
  Effect.map(
    asked(() => what.boundingBox()),
    (box) => (box === null ? Infinity : box.y + box.height),
  );

/** How often the ticket that the sample gives to Ada stands in what the first page has for its reader. */
const timesForYou = (page: Page) =>
  asked(() => page.getByRole("region", { name: "For you", exact: true }).getByText("Umlaute im Domainnamen").count());

const Entry = Schema.Struct({ url: Schema.String });

/** A link with which a program of the operator lets the sample customer in. It works once. */
const entryOf = Effect.fn("entryOf")(function* () {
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
const consentOf = Effect.fn("consentOf")(function* (customer: BrowserContext, url: string) {
  const staff = yield* Office;
  const back = "https://forum.example/back";
  const added = yield* asked(() =>
    staff.request.post(at("/api/staff/applications"), {
      headers: { "sec-fetch-site": "same-origin" },
      data: { name: "Forum", address: "https://forum.example", returnAddresses: [back] },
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

/** An address in the country that a browser from Great Britain proposes. */
const residence = {
  "address.lines": "1 High Street",
  "address.locality": "Leeds",
  "address.postcode": "LS1 4AP",
};

/** Fills in the form of a page and sends it, which leads to another page. */
const send = Effect.fn("send")(function* (page: Page, values: Readonly<Record<string, string>>, next: string | RegExp) {
  yield* Effect.forEach(Record.toEntries(values), ([name, value]) =>
    asked(() => page.locator(`main form [name="${name}"]`).fill(value)),
  );
  yield* asked(() => page.locator("main form button[type=submit]").click());
  yield* asked(() => page.waitForURL(next));
});

const follow = Effect.fn("follow")(function* (page: Page, address: string) {
  yield* asked(() => page.locator(`main a[href="${address}"]`).first().click());
  yield* asked(() => page.waitForURL(`**${address}`));
});

/** Where something ends, as English is written. */
const endOf = (part: Locator) =>
  Effect.map(
    asked(() => part.boundingBox()),
    (box) => box !== null && Math.round(box.x + box.width),
  );

const boxOf = (part: Locator) =>
  Effect.flatMap(
    asked(() => part.boundingBox()),
    (box) => Effect.fromNullishOr(box),
  );

/** Puts a product with a domain into the cart, without which nothing leads to the checkout. */
const fillCart = Effect.fn("fillCart")(function* (page: Page) {
  yield* follow(page, at("/store/web-hosting"));
  yield* follow(page, at("/store/web-hosting/starter"));
  // One that they have already is the last choice.
  yield* asked(() => page.getByRole("radio").last().check());
  yield* send(page, { "domain.name": "flow.example" }, "**/cart");
});

const services = Office.layer.pipe(
  Layer.provideMerge(Installation.layer),
  Layer.provideMerge(Layer.merge(NodeHttpClient.layerNodeHttp, Digest.layerWebCrypto)),
);

layer(services, {
  timeout: "2 minutes",
  excludeTestServices: true,
})("The pages", (it) => {
  it.effect(
    "for customers and visitors",
    () =>
      Effect.gen(function* () {
        const { url } = yield* Installation;
        const browser = yield* browsers;
        // Links in mails lead to these, another service to the next one, and to the last one the links of affiliates.
        const { code } = yield* affiliateOf(browser, url);
        const abroad = yield* visitor(browser, { baseURL: url, locale: "fr" });
        const shop = yield* opened(abroad);
        yield* asked(() => shop.goto(at("/store")));
        yield* fillCart(shop);
        const strangers = yield* walk(abroad, CustomerRoute, [
          at("/"),
          at("/cart"),
          at("/password/token"),
          at("/invitation/token"),
          at("/unsubscribe/token"),
          at("/login/with/google?error=access_denied"),
          at(`/a/${code}`),
        ]);
        const context = yield* visitor(browser, { baseURL: url, locale: "de" });
        yield* signIn(context, url, "customer", lena);
        const page = yield* opened(context);
        yield* asked(() => page.goto(at("/store")));
        yield* fillCart(page);
        // Other applications send customers here, to ask them whether they may learn who they are.
        const consent = yield* consentOf(context, url);
        const customers = yield* walk(context, CustomerRoute, [
          at("/cart"),
          at("/"),
          at("/verify/token"),
          consent,
          // Nothing leads there while no way to pay keeps payment methods.
          at("/account/payment-methods"),
        ]);
        // A program of the operator lets them in too, but only to one account, and not to what is theirs alone.
        const entry = yield* entryOf();
        const entered = yield* look(yield* visitor(browser, { baseURL: url, locale: "en" }), entry);
        assert.deepStrictEqual([...strangers.problems, ...customers.problems, ...entered.problems], []);
        assert.deepStrictEqual(Array.intersection(strangers.unseen, customers.unseen), ["Enter", "NotFound"]);
      }),
    { timeout: walking },
  );

  it.effect("take a stranger from the link of an affiliate to a service that is paid for", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const { code } = yield* affiliateOf(browser, url);
      const page = yield* opened(yield* visitor(browser, { baseURL: url, locale: "en-GB" }));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at(`/a/${code}`)));
      yield* asked(() => page.waitForURL("**/store"));
      yield* fillCart(page);
      yield* follow(page, at("/checkout"));
      // Who they are and what they order is one form, so nobody is held back for something that is not sent.
      yield* send(
        page,
        {
          ...Record.mapKeys({ ...residence, name: "Sam Reed", email: "sam@example.com" }, (name) => `account.${name}`),
          password,
          "order.notes": "The old site goes on 1 March.",
        },
        "**/invoices/*",
      );
      const invoice = String.slice(path.length)(new URL(page.url()).pathname);

      const office = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(office, url, "staff", staffEmail);
      const desk = yield* opened(office);
      yield* asked(() => desk.goto(at(`/admin${invoice}`)));
      yield* asked(() => desk.getByText("Enter a payment").click());
      const receipt = desk.getByRole("alertdialog");
      yield* asked(() => receipt.locator("[name=reference]").fill("BACS 1"));
      yield* asked(() => receipt.locator("button[type=submit]").click());
      yield* asked(() => desk.getByText("BACS 1").waitFor());

      yield* asked(() => page.reload());
      yield* asked(() => page.locator("main .badge").getByText("Paid", { exact: true }).waitFor());
      yield* asked(() => page.goto(at("/services")));
      yield* asked(() => page.getByText("flow.example").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let somebody sign in at the checkout, and go on there with the same cart", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      // There is one way on, whatever else can be done with the cart.
      const filled = page.locator("main .md-button--filled");
      yield* asked(() => filled.first().waitFor());
      assert.deepStrictEqual(yield* asked(() => filled.allInnerTexts()), ["Go to checkout"]);
      yield* follow(page, at("/checkout"));
      const kept = asked(() => page.evaluate(() => localStorage.getItem("wsctl-cart")));
      const cart = yield* kept;
      // What was filled in for a new account is not needed any more, and what belongs to the order stays.
      yield* asked(() => page.locator('main form [name="account.email"]').fill(lena));
      yield* asked(() => page.locator('main form [name="order.notes"]').fill("As before, please."));
      yield* asked(() => page.getByRole("link", { name: "I have an account" }).click());
      const dialog = page.getByRole("alertdialog");
      yield* asked(() => dialog.locator("[name=email]").fill(lena));
      yield* asked(() => dialog.locator("[name=password]").fill(password));
      yield* asked(() => dialog.locator("button[type=submit]").click());
      yield* asked(() => page.locator('main form:not(:has([name="account.email"])) [name="order.notes"]').waitFor());
      assert.strictEqual(new URL(page.url()).pathname, at("/checkout"));
      assert.strictEqual(yield* kept, cart);
      const notes = page.locator('main form [name="order.notes"]');
      assert.strictEqual(yield* asked(() => notes.inputValue()), "As before, please.");
      yield* send(page, {}, "**/invoices/*");
      yield* asked(() => page.getByText("flow.example").first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep what somebody new has written while nobody says what it costs", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en-GB" }));
      yield* asked(() => page.goto(at("/store")));
      yield* fillCart(page);
      yield* follow(page, at("/checkout"));
      const field = (name: string) => page.locator(`main form [name="${name}"]`);
      yield* asked(() => field("account.name").fill("Sam Reed"));
      // The price depends on the number, so it is asked for anew.
      const quotes = "**/api/store/quotes*";
      yield* asked(() => page.route(quotes, (route) => route.abort()));
      yield* asked(() => field("account.taxId").fill("GB123456789"));
      const wrong = page.locator("main form").getByRole("alert");
      yield* asked(() => wrong.waitFor());
      assert.strictEqual(yield* asked(() => field("account.name").inputValue()), "Sam Reed");
      yield* asked(() => page.unroute(quotes));
      yield* asked(() => field("account.taxId").fill(""));
      yield* asked(() => wrong.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => field("account.name").inputValue()), "Sam Reed");
    }).pipe(Effect.scoped),
  );

  it.effect("lead on from an empty cart", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      yield* Effect.forEach([at("/cart"), at("/checkout")], (address) =>
        Effect.gen(function* () {
          yield* asked(() => page.goto(address));
          yield* Effect.forEach(["Find a domain", "See the store"], (name) =>
            asked(() => page.locator("main .empty").getByRole("link", { name, exact: true }).waitFor()),
          );
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("compare plans line by line, beside each other or one below the other", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide }));
      yield* asked(() => page.goto(at("/store/web-hosting"), { waitUntil: "networkidle" }));
      assert.deepStrictEqual(yield* asked(() => page.locator("main .plan .md-button--filled").allInnerTexts()), [
        "Choose Trial",
        "Choose Starter",
        "Choose Business",
      ]);
      assert.deepStrictEqual(yield* asked(() => page.locator("main .plan:has(.badge) h2").allInnerTexts()), [
        "Starter",
      ]);

      const plans = yield* asked(() => page.locator("main .plan").all());
      const lines = Effect.forEach(plans, (plan) => asked(() => plan.locator("dt").allInnerTexts()));
      const heights = Effect.forEach(plans, (plan) =>
        Effect.flatMap(
          asked(() => plan.locator("dt").all()),
          Effect.forEach((line) =>
            Effect.map(
              asked(() => line.boundingBox()),
              (box) => Math.round(box?.y ?? 0),
            ),
          ),
        ),
      );
      const [first = [], ...others] = yield* lines;
      // All of them have a certificate, which says nothing about which one to take.
      assert.deepStrictEqual(first, ["Storage", "Websites", "Mail accounts", "Daily backups", "TLS certificate"]);
      assert.deepStrictEqual(others, [first, first]);
      const [row = [], ...rows] = yield* heights;
      assert.deepStrictEqual(rows, [row, row]);

      yield* asked(() => page.setViewportSize({ width: 390, height: 900 }));
      assert.deepStrictEqual(yield* lines, [first, first, first]);
      const [top = 0, middle = 0, bottom = 0] = Array.map(yield* heights, ([y = 0]) => y);
      assert.isTrue(top < middle && middle < bottom);
    }).pipe(Effect.scoped),
  );

  it.effect("keep what a plan costs in sight while it is configured, on a wide screen and on a narrow one", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const total = page.locator("main .sum-total");
      const put = page.getByRole("button", { name: "Add to cart" });
      // The scripts draw the page anew once they have started, and again as a price comes in.
      const inSight = Effect.andThen(settled(page), Effect.all([isInSight(page, total), isInSight(page, put)]));
      yield* Effect.forEach([1280, 390], (width) =>
        Effect.gen(function* () {
          yield* asked(() => page.setViewportSize({ width, height: 900 }));
          yield* asked(() => page.goto(at("/store/web-hosting/starter"), { waitUntil: "networkidle" }));
          // The sum is on the page before it has its amount.
          yield* asked(() => total.getByText("€15.40").waitFor());
          assert.deepStrictEqual(yield* inSight, [true, true]);

          yield* asked(() => page.getByRole("radio", { name: /per year/u }).check());
          yield* asked(() => total.getByText("€55.00").waitFor());
          assert.deepStrictEqual(yield* inSight, [true, true]);

          const last = page.getByRole("textbox", { name: "Domain name" });
          yield* asked(() => last.focus());
          assert.deepStrictEqual(yield* inSight, [true, true]);
          const [field, sum] = yield* Effect.all([asked(() => last.boundingBox()), asked(() => total.boundingBox())]);
          assert(field !== null && sum !== null);
          const isBeside = field.x + field.width <= sum.x;
          assert.isTrue(isBeside || field.y + field.height <= sum.y, "the sum covers no field");
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("have the state of a ticket at the end of its line, on a wide screen and on a narrow one", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      yield* asked(() => page.goto(at("/tickets")));
      yield* asked(() => page.locator("main .list th a").first().click());
      const line = page.locator("main .row-apart:has(h1)");
      yield* asked(() => line.waitFor());
      yield* Effect.forEach([1280, 390], (width) =>
        Effect.gen(function* () {
          yield* asked(() => page.setViewportSize({ width, height: 900 }));
          assert.strictEqual(yield* endOf(line.locator(".badge")), yield* endOf(line));
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("keep the field for an answer in view, and change a ticket where it says what it is", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const sent = Array.empty<string>();
      page.on("request", (request) => {
        if (request.method() !== "GET") sent.push(request.method());
      });
      yield* asked(() => page.goto(at("/admin/tickets?status=pending"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "Umlaute im Domainnamen" }).click());
      const field = page.getByRole("region", { name: "Write" }).getByRole("textbox");
      const isInView = Effect.map(
        asked(() => field.boundingBox()),
        (box) => box !== null && box.y > 0 && box.y + box.height <= wide.height,
      );
      const write = Effect.fnUntraced(function* (message: string) {
        yield* asked(() => field.focus());
        yield* asked(() => page.getByRole("radio", { name: "Internal note" }).click());
        yield* asked(() => field.fill(message));
        yield* asked(() => page.getByRole("button", { name: "Save note" }).click());
        yield* asked(() => page.getByRole("log").getByText(String.takeRight(10)(message)).waitFor());
      });

      yield* asked(() => field.waitFor());
      yield* Effect.forEach(Array.range(1, 7), (number) =>
        write(`${String.repeat(20)(`A long note about it.\n\n`)}Note no. ${number}`),
      );
      assert.isTrue(yield* isInView);

      sent.length = 0;
      const priority = page.getByRole("combobox", { name: "Priority" });
      yield* asked(() => priority.click());
      yield* asked(() => page.getByRole("option", { name: "Low" }).click());
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => page.getByText("Undone.").first().waitFor());
      assert.deepStrictEqual(sent, ["PATCH", "PATCH"]);

      const question = page.getByRole("alertdialog", { name: "Discard what you have entered?" });
      const projects = page.getByRole("link", { name: "Projects", exact: true }).first();
      yield* asked(() => field.fill("Not done yet"));
      yield* asked(() => projects.click());
      yield* asked(() => question.getByRole("button", { name: "Cancel" }).click());
      assert.strictEqual(yield* asked(() => field.inputValue()), "Not done yet");

      // A form in front of the page goes alone, and what is written behind it stays.
      yield* asked(() => page.locator("main .head").getByRole("button").last().click());
      yield* asked(() => page.getByRole("menuitem", { name: "Subject and copies" }).click());
      const subject = page.getByRole("textbox", { name: "Subject" });
      yield* asked(() => subject.fill("Another subject"));
      yield* asked(() => page.keyboard.press("Escape"));
      yield* asked(() => question.getByRole("button", { name: "Discard" }).click());
      // What closes is there until it has faded out.
      yield* asked(() => question.waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => subject.count()), 0);
      assert.strictEqual(yield* asked(() => field.inputValue()), "Not done yet");

      yield* asked(() => projects.click());
      yield* asked(() => question.getByRole("button", { name: "Discard" }).click());
      yield* asked(() => page.waitForURL("**/admin/projects"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep the way to save a long form in view as long as something is not saved", () =>
    Effect.gen(function* () {
      const session = yield* Office;
      yield* Effect.forEach([wide, narrow], (viewport) =>
        Effect.gen(function* () {
          const page = yield* opened(session);
          yield* asked(() => page.setViewportSize(viewport));
          yield* asked(() => page.goto(at("/admin/settings/invoices"), { waitUntil: "networkidle" }));
          const format = page.getByRole("textbox", { name: "Format" }).first();
          const before = yield* asked(() => format.inputValue());
          yield* asked(() => format.fill("7-{NUMBER}"));
          yield* asked(() => page.getByText("1 change", { exact: true }).waitFor());
          const box = yield* asked(() => page.getByRole("button", { name: "Save", exact: true }).boundingBox());
          assert.isTrue(box !== null && box.y > 0 && box.y + box.height <= viewport.height);
          yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
          assert.strictEqual(yield* asked(() => format.inputValue()), before);
        }),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("go on to where a form leads that was filled in and sent, and hold nobody back", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const office = yield* visitor(browser, { baseURL: url, locale: "en-GB" });
      yield* signIn(office, url, "staff", staffEmail);
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/customers/new"), { waitUntil: "networkidle" }));
      yield* send(page, { ...residence, name: "Noor Haddad", email: "noor@example.com" }, /\/[\da-f-]{36}$/u);

      yield* asked(() => page.goto(at("/admin/order-statuses?edit=new"), { waitUntil: "networkidle" }));
      const inFront = page.getByRole("alertdialog");
      yield* asked(() => inFront.getByRole("textbox").first().fill("Waits for a call"));
      yield* asked(() => inFront.locator("button[type=submit]").click());
      yield* asked(() => page.waitForURL("**/admin/order-statuses"));
      yield* asked(() => inFront.waitFor({ state: "detached" }));

      // This page comes again as a whole, as the name of whoever reads it stands on all of them.
      yield* asked(() => page.goto(at("/admin/profile"), { waitUntil: "networkidle" }));
      const signature = page.locator("main form [name=signature]");
      yield* asked(() => signature.fill("Ask for me."));
      yield* asked(() =>
        Promise.all([page.waitForEvent("load"), page.getByRole("button", { name: "Save", exact: true }).click()]),
      );
      assert.strictEqual(yield* asked(() => signature.inputValue()), "Ask for me.");
      assert.deepStrictEqual(problems, []);

      const customer = yield* visitor(browser, { baseURL: url, locale: "en" });
      yield* signIn(customer, url, "customer", hanako);
      const ticket = yield* opened(customer);
      const others = listenTo(ticket);
      yield* asked(() => ticket.goto(at("/tickets/new"), { waitUntil: "networkidle" }));
      yield* asked(() => ticket.locator("main form").getByRole("radio").first().click());
      yield* send(ticket, { subject: "A question", message: "Where do I begin?" }, /\/tickets\/[A-Z\d]+$/u);
      assert.deepStrictEqual(others, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep what customers have written until they sign out, and ask before the rest is lost", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide });
      yield* signIn(context, url, "customer", hanako);
      const page = yield* opened(context);
      const text = page.locator("main form textarea").first();
      const come = asked(() => page.goto(at("/tickets/new"), { waitUntil: "networkidle" }));
      const leave = asked(() =>
        page
          .locator(`a[href="${at("/services")}"]`)
          .first()
          .click(),
      );
      yield* come;
      yield* asked(() => text.fill("Half a question"));
      // It is there again afterwards, so nobody is asked.
      yield* leave;
      yield* asked(() => page.waitForURL("**/services"));
      yield* come;
      assert.strictEqual(yield* asked(() => text.inputValue()), "Half a question");
      yield* asked(() => page.locator("main form").getByRole("radio").first().click());
      yield* leave;
      const question = page.getByRole("alertdialog");
      yield* asked(() => question.getByRole("button").first().click());
      assert.strictEqual(new URL(page.url()).pathname, at("/tickets/new"));
      yield* leave;
      yield* asked(() => question.getByRole("button").last().click());
      yield* asked(() => page.waitForURL("**/services"));

      yield* asked(() => page.locator(".account-menu button[aria-haspopup]").click());
      yield* asked(() =>
        Promise.all([page.waitForEvent("load"), page.locator(".account-menu [role=menuitem]").last().click()]),
      );
      yield* signIn(context, url, "customer", hanako);
      yield* come;
      assert.strictEqual(yield* asked(() => text.inputValue()), "");
    }).pipe(Effect.scoped),
  );

  it.effect("lead from the first page to the payment of everything that is open with one click", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/"), { waitUntil: "networkidle" }));
      const invoices = yield* asked(() => page.locator("main .notice a[href*='/invoices/']").allInnerTexts());
      assert.isAbove(invoices.length, 1);
      const filled = page.locator("main .md-button--filled");
      assert.strictEqual(yield* asked(() => filled.count()), 1);
      yield* asked(() => filled.click());
      yield* asked(() => page.waitForURL("**/joint-payments"));
      yield* Effect.forEach(invoices, (number) =>
        asked(() => page.getByRole("checkbox", { name: `${number}:`, checked: true }).waitFor()),
      );
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("find the tickets of a customer by what was said in them, at an address that says so", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      const problems = listenTo(page);
      const rows = page.locator("main .list tbody tr");
      yield* asked(() => page.goto(at("/tickets"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("searchbox").fill("no ticket says this"));
      yield* asked(() => page.waitForURL("**/tickets?search=*"));
      yield* asked(() => page.locator("main .empty").waitFor());
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => rows.count()), 0);
      yield* asked(() => page.getByRole("searchbox").fill(""));
      yield* asked(() => page.waitForURL("**/tickets"));
      yield* asked(() => rows.first().waitFor());
      const chip = page.locator("main .md-chip").last();
      yield* asked(() => chip.click());
      yield* asked(() => page.waitForURL("**/tickets?turn=closed"));
      yield* asked(() => chip.click());
      yield* asked(() => page.waitForURL("**/tickets"));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say the same of a ticket wherever they name it", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      const ticket = "a[href*='/tickets/']";
      yield* asked(() => page.goto(at("/")));
      const line = page
        .locator("main .brief li")
        .filter({ has: page.locator(ticket) })
        .first();
      const said = yield* asked(() => line.locator(".badge").innerText());
      const href = yield* asked(() => line.locator(ticket).getAttribute("href"));
      yield* asked(() => page.goto(at("/tickets")));
      const row = page.locator("main .list tr").filter({ has: page.locator(`a[href='${href}']`) });
      assert.strictEqual(yield* asked(() => row.locator(".badge").first().innerText()), said);
      yield* asked(() => page.goto(href ?? ""));
      assert.strictEqual(yield* asked(() => page.locator("main .row-apart:has(h1) .badge").innerText()), said);
    }).pipe(Effect.scoped),
  );

  it.effect("name a current issue to those whom it concerns, until they close it or it is over", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const office = yield* open(url);
      yield* enter(office, "staff", staffEmail);
      const { setup, staffContent, staffServices } = office.staff;
      const [server] = yield* setup.servers();
      const serverId = server?.id ?? null;
      const { entries } = yield* staffServices.list({ query: { search: "toechter.example", status: "active" } });
      yield* Effect.forEach(entries, ({ id }) =>
        Effect.gen(function* () {
          const service = yield* staffServices.get({ params: { id } });
          const payload = { ...Struct.omit(service, ["billing"]), serverId, firstAmount: service.first.amount };
          yield* staffServices.edit({ params: { id }, payload });
        }),
      );
      const title = "No mails on this server";
      const begun = DateTime.subtract(yield* DateTime.now, { hours: 1 });
      const issue = NetworkIssueInput.make({
        title: { en: title },
        body: { en: "We are looking for the cause." },
        kind: "outage",
        serverId,
        priority: "high",
        status: "investigating",
        startsAt: begun,
        endsAt: null,
      });
      const id = yield* staffContent.addNetworkIssue({ payload: issue });

      const visit = Effect.fnUntraced(function* (email: string) {
        const context = yield* visitor(browser, { baseURL: url, locale: "en" });
        yield* signIn(context, url, "customer", email);
        return yield* opened(context);
      });
      /** Those of the pages that name the issue. */
      const naming = (page: Page, addresses: ReadonlyArray<string>) =>
        Effect.filter(addresses, (address) =>
          Effect.gen(function* () {
            yield* asked(() => page.goto(address));
            return (yield* asked(() => page.locator(".notices").getByRole("link", { name: title }).count())) > 0;
          }),
        );
      const pages = [at("/cart"), at("/invoices"), at("/tickets")];

      const concerned = yield* visit(lena);
      yield* asked(() => concerned.goto(at("/invoices")));
      const invoice = yield* asked(() => concerned.locator("main a[href*='/invoices/']").first().getAttribute("href"));
      const theirs = [...pages, invoice ?? ""];
      assert.deepStrictEqual(yield* naming(concerned, theirs), theirs);
      assert.deepStrictEqual(yield* naming(yield* visit(hanako), pages), []);

      // The browser remembers what was closed, and another one does not know of it.
      yield* asked(() => concerned.waitForLoadState("networkidle"));
      yield* asked(() => concerned.locator(".notices li").filter({ hasText: title }).getByRole("button").click());
      yield* asked(() => concerned.getByRole("link", { name: title }).waitFor({ state: "detached" }));
      assert.deepStrictEqual(yield* naming(concerned, theirs), []);
      const elsewhere = yield* visit(lena);
      assert.deepStrictEqual(yield* naming(elsewhere, pages), pages);
      // It leads to the entry itself, though the page has to ask for that first.
      yield* asked(() => elsewhere.waitForLoadState("networkidle"));
      yield* asked(() => elsewhere.getByRole("link", { name: title }).click());
      yield* asked(() => elsewhere.locator(`[id="${id}"]:focus`).waitFor());

      yield* staffContent.editNetworkIssue({ params: { id }, payload: { ...issue, status: "resolved" } });
      assert.deepStrictEqual(yield* naming(elsewhere, pages), []);
    }).pipe(Effect.scoped),
  );

  it.effect("propose the country of a visitor only if the browser tells it, and that of the operator first", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const page = yield* opened(yield* visitor(browser, { baseURL: url, locale: "de" }));
      const country = page.getByRole("combobox", { name: "Land" });
      yield* asked(() => page.goto(at("/register"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => country.inputValue()), "");
      yield* asked(() => country.click());
      assert.strictEqual(yield* asked(() => page.getByRole("option").first().innerText()), "Japan");
      const abroad = yield* opened(yield* visitor(browser, { baseURL: url, locale: "de-AT" }));
      yield* asked(() => abroad.goto(at("/register"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => abroad.getByRole("combobox", { name: "Land" }).inputValue()), "Österreich");
    }).pipe(Effect.scoped),
  );

  it.effect("let staff find a customer with the keyboard alone", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/health"), { waitUntil: "networkidle" }));
      // Until its scripts run, the search is a link to its page, and nothing listens for the key.
      yield* asked(() => page.getByRole("button", { name: "Search everything" }).waitFor());
      yield* asked(() => page.keyboard.press("/"));
      yield* asked(() => page.keyboard.type("tochter lena"));
      yield* asked(() => page.getByRole("option", { name: "Lena Schmidt" }).first().waitFor());
      // Enter alone leads to the page of all that is found.
      yield* asked(() => page.keyboard.press("ArrowDown"));
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Lena Schmidt" }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff put a list in order, choose from it and go through it with the keyboard", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide });
      yield* signIn(context, url, "staff", staffEmail);
      const page = yield* opened(context);
      const problems = listenTo(page);
      const rows = page.locator(".records tbody th a");
      const head = page.getByRole("columnheader", { name: "Name" });
      const bar = page.getByRole("group", { name: "With what is chosen" });
      const everyone = page.getByRole("checkbox", { name: "Choose all" });
      const press = (key: string) => asked(() => page.keyboard.press(key));
      const names = asked(() => rows.allInnerTexts());
      const isAtFirst = asked(() => rows.first().evaluate((row) => row === document.activeElement));

      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      yield* asked(() => head.getByRole("button").click());
      yield* asked(() => page.waitForURL("**/admin/customers?order=name"));
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      assert.strictEqual(yield* asked(() => head.getAttribute("aria-sort")), "ascending");
      const ordered = yield* names;
      assert.isAbove(ordered.length, 2);
      assert.deepStrictEqual(ordered, Array.sort(ordered, inEnglish));

      // Everything that a filter offers can be chosen, and taken back.
      const debt = page.getByRole("button", { name: "To be paid" }).first();
      yield* asked(() => debt.click());
      yield* asked(() => page.getByRole("menuitemradio", { name: "Owes money" }).click());
      yield* asked(() => page.waitForURL("**/admin/customers?owing=any&order=name"));
      yield* asked(() => page.getByRole("button", { name: "Owes money" }).click());
      yield* asked(() => page.getByRole("menuitemradio", { name: "All" }).click());
      yield* asked(() => page.waitForURL("**/admin/customers?order=name"));
      yield* asked(() => rows.nth(ordered.length - 1).waitFor());

      assert.strictEqual(yield* asked(() => bar.count()), 0);
      yield* asked(() => rows.first().focus());
      yield* press("ArrowDown");
      yield* press("x");
      yield* asked(() => bar.getByText("1 chosen", { exact: true }).waitFor());
      assert.isTrue(yield* asked(() => page.getByRole("checkbox", { name: `Choose ${ordered[1]}` }).isChecked()));
      assert.strictEqual(yield* asked(() => everyone.getAttribute("aria-checked")), "mixed");
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => rows.nth(1).focus());
      yield* press("x");
      yield* asked(() => bar.waitFor({ state: "detached" }));

      // Nobody is lost once the bar has gone with what they pressed in it.
      yield* asked(() => everyone.click());
      yield* asked(() => bar.getByRole("button", { name: "Choose none" }).click());
      yield* asked(() => page.locator(".several:focus").waitFor());

      yield* asked(() => rows.last().focus());
      yield* press("Home");
      assert.isTrue(yield* isAtFirst);
      yield* press("Enter");
      yield* asked(() => page.getByRole("heading", { level: 1, name: ordered[0] ?? "" }).waitFor());
      yield* asked(() => page.goBack());
      yield* asked(() => rows.first().waitFor());
      assert.deepStrictEqual(yield* names, ordered);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff see what is owed, and settle it by hand", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const rows = page.locator(".records tbody tr");
      const tiles = page.locator("main .tiles a");
      const bar = page.getByRole("group", { name: "With what is chosen" });
      const inFront = page.getByRole("alertdialog");
      const count = asked(() => rows.count());

      yield* asked(() => page.goto(at("/admin/invoices"), { waitUntil: "networkidle" }));
      const all = yield* count;
      assert.isAbove(yield* asked(() => tiles.count()), 0);
      // Each figure leads to just what it counts, and back to all.
      yield* Effect.forEach(yield* asked(() => tiles.all()), (tile) =>
        Effect.gen(function* () {
          const said = Number.parseInt(yield* asked(() => tile.locator(".small").innerText()), 10);
          assert.isAbove(said, 0);
          yield* asked(() => tile.click());
          yield* asked(() => tile.and(page.locator("[aria-current]")).waitFor());
          yield* asked(() => rows.nth(said).waitFor({ state: "detached" }));
          assert.strictEqual(yield* count, said);
          yield* asked(() => tile.click());
          yield* asked(() => page.waitForURL("**/admin/invoices"));
          yield* asked(() => rows.nth(all - 1).waitFor());
        }),
      );

      // On a small screen the figures take several lines, and what can be done with an invoice leaves the list in sight.
      yield* asked(() => page.setViewportSize(narrow));
      yield* asked(() => rows.first().getByRole("checkbox").click());
      yield* asked(() => bar.waitFor());
      assert.isAtMost(yield* asked(() => page.evaluate(() => document.documentElement.scrollWidth)), narrow.width);
      for (const tile of yield* asked(() => tiles.all())) {
        const { width, x } = yield* boxOf(tile);
        assert.isAtMost(x + width, narrow.width);
      }
      const { height } = yield* boxOf(bar);
      assert.isBelow(height, narrow.height / 4);
      // It leaves the page wide.
      assert.deepStrictEqual(yield* cutOff(page), []);

      yield* asked(() => page.goto(at("/admin/invoices?status=unpaid"), { waitUntil: "networkidle" }));
      yield* asked(() => rows.locator("th a").first().focus());
      yield* asked(() => page.keyboard.press("x"));
      yield* asked(() => bar.getByRole("link", { name: "Give more time to pay" }).focus());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => inFront.locator("input:focus").waitFor());
      yield* asked(() => page.keyboard.press("Enter"));
      yield* asked(() => bar.waitFor({ state: "detached" }));
      // Invoices of several customers are never made one.
      yield* asked(() => page.getByRole("checkbox", { name: "Choose all" }).click());
      yield* asked(() => bar.getByRole("button", { name: "More" }).focus());
      yield* asked(() => page.keyboard.press("Enter"));
      const merge = page.getByRole("menuitem", { name: "Merge invoices" });
      yield* asked(() => merge.getByText("of one customer").waitFor());
      assert.strictEqual(yield* asked(() => merge.getAttribute("aria-disabled")), "true");
      yield* asked(() => page.keyboard.press("Escape"));

      yield* asked(() => rows.locator("th a").first().click());
      const paying = page.getByRole("link", { name: "Enter a payment" });
      yield* asked(() => paying.waitFor());
      // What it is about comes before what can be done, which is a few buttons and a menu.
      yield* asked(() => page.setViewportSize(narrow));
      const [title, owed, first] = yield* Effect.all([
        boxOf(page.getByRole("heading", { level: 1 })),
        boxOf(page.locator("main .head strong").first()),
        boxOf(paying),
      ]);
      assert.isBelow(owed.y - title.y, 400);
      assert.isBelow(owed.y, first.y);
      // A line of the invoice may be long, and is told whole wherever it is corrected.
      yield* asked(() => page.locator("main .head").getByRole("button", { name: "More" }).click());
      yield* asked(() => page.getByRole("menuitem", { name: "Issue a credit note" }).click());
      const taken = page.getByRole("group", { name: "What is taken back?" });
      // Of several lines, none is ticked at first.
      yield* asked(() => taken.getByRole("checkbox").first().check());
      yield* asked(() => page.locator("main form").getByRole("textbox", { name: "Amount" }).first().waitFor());
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.locator("main form").getByRole("link", { name: "Cancel" }).click());
      assert.isAtMost(yield* asked(() => page.locator("main .head :is(a.md-button, button)").count()), 5);

      yield* asked(() => paying.click());
      yield* asked(() => inFront.getByRole("combobox").first().click());
      yield* asked(() => page.getByRole("option", { name: "Another way" }).click());
      yield* asked(() => inFront.getByRole("textbox", { name: "Which way?" }).fill("Cash"));
      yield* asked(() => inFront.locator("button[type=submit]").click());
      yield* asked(() => inFront.waitFor({ state: "detached" }));
      yield* asked(() => page.locator("main .head .badge").getByText("Paid", { exact: true }).waitFor());

      yield* asked(() => page.getByRole("link", { name: "Pay back" }).click());
      yield* asked(() => inFront.getByRole("textbox", { name: "Amount" }).fill("1.00"));
      yield* asked(() => inFront.getByRole("textbox", { name: "Reason" }).fill("One hour less"));
      yield* asked(() => inFront.getByRole("button", { name: "Pay back" }).click());
      yield* asked(() => page.getByRole("button", { name: "Show it" }).click());
      yield* asked(() => page.waitForURL("**/admin/corrections?search=*"));
      yield* asked(() => page.locator("main").getByText("One hour less").waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff work off the orders that wait, one after the other, with one key for each", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const rows = page.locator(".pane-list .records tbody tr");
      const shown = page.locator(".pane-entry").getByRole("heading", { name: /^Order \d+$/u });
      const told = page.getByText(/^Order \d+ is accepted\.$/u);
      const press = (key: string) => asked(() => page.keyboard.press(key));
      const title = asked(() => shown.innerText());
      const shows = (name: string) =>
        asked(() => page.locator(".pane-entry").getByRole("heading", { name, exact: true }).waitFor());

      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main a[href$='/admin/orders?status=pending']").first().click());
      yield* asked(() => shown.waitFor());
      yield* asked(() => page.waitForURL(/[?&]open=/u));
      const waiting = yield* asked(() => rows.count());
      assert.isAbove(waiting, 1);
      const first = yield* title;
      assert.deepStrictEqual(yield* obstacles(page), []);
      assert.deepStrictEqual(yield* cutOff(page), []);
      yield* asked(() => page.setViewportSize(wide));
      yield* shows(first);

      yield* press("j");
      yield* asked(() => page.getByText(`2 of ${waiting}`, { exact: true }).waitFor());
      const second = yield* title;
      assert.notStrictEqual(second, first);
      yield* press("k");
      yield* shows(first);

      yield* press("c");
      yield* asked(() => page.getByRole("alertdialog", { name: /^Cancel order/u }).waitFor());
      yield* press("Escape");
      yield* asked(() => page.getByRole("alertdialog").waitFor({ state: "detached" }));

      // Whoever presses twice does not accept an order that they have not seen.
      yield* press("a");
      yield* press("a");
      yield* asked(() => told.waitFor());
      yield* shows(second);
      yield* asked(() => rows.nth(waiting - 1).waitFor({ state: "detached" }));
      assert.strictEqual(yield* asked(() => rows.count()), waiting - 1);
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* shows(first);
      yield* asked(() => rows.nth(waiting - 1).waitFor());

      // Where there is no room for both, the order is there alone, and the list one step back.
      yield* asked(() => page.setViewportSize(narrow));
      yield* asked(() => rows.first().waitFor({ state: "hidden" }));
      yield* asked(() => page.getByRole("link", { name: "All waiting orders" }).click());
      yield* asked(() => rows.first().waitFor());
      yield* asked(() => shown.waitFor({ state: "hidden" }));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff order for a customer whom they find by the address, and say what is missing", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(wide));
      const problems = listenTo(page);
      const sum = page.getByRole("region", { name: "What it comes to" });
      const take = (what: string, option: string) =>
        Effect.gen(function* () {
          yield* asked(() => page.keyboard.type(what));
          yield* asked(() => page.getByRole("option", { name: option }).waitFor());
          yield* asked(() => page.keyboard.press("Enter"));
        });

      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("button", { name: "New", exact: true }).click());
      yield* asked(() => page.getByRole("menuitem", { name: "New order" }).click());
      yield* asked(() => page.getByRole("alertdialog").getByRole("combobox", { name: "Customer" }).click());
      yield* take(joao, "João Souza");
      yield* asked(() => page.waitForURL("**/new-order"));

      yield* asked(() => page.getByRole("combobox", { name: "Add a product" }).click());
      yield* take("hosting start", "Starter");
      yield* asked(() => sum.getByText("Domain missing").waitFor());
      yield* asked(() => sum.getByText("The invoice is written in Português (Brasil).").waitFor());
      yield* asked(() => page.getByRole("textbox", { name: "Domain" }).fill("novo.example"));
      yield* asked(() => sum.getByText(/novo\.example/u).waitFor());
      yield* asked(() => sum.getByText("Total", { exact: true }).waitFor());
      assert.strictEqual(yield* asked(() => sum.getByText("Domain missing").count()), 0);
      assert.deepStrictEqual(yield* obstacles(page), []);
      yield* asked(() => sum.getByRole("button", { name: "Place the order" }).click());
      yield* asked(() => page.getByRole("heading", { level: 1, name: /^Order \d+$/u }).waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("have many rows on a wide screen, and a card for each where there is little room", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", viewport: wide });
      yield* signIn(context, url, "staff", staffEmail);
      const page = yield* opened(context);
      const row = page.locator(".records tbody tr").first();
      const box = Effect.flatMap(
        asked(() => row.boundingBox()),
        (found) => Effect.fromNullishOr(found),
      );
      yield* asked(() => page.goto(at("/admin/orders"), { waitUntil: "networkidle" }));
      const { height, y } = yield* box;
      assert.isAtLeast(Math.floor((wide.height - y) / height), 12);

      yield* asked(() => page.goto(at("/admin/customers"), { waitUntil: "networkidle" }));
      const middles = asked(() =>
        row.locator("th, td:has([data-beside])").evaluateAll((cells) =>
          // oxlint-disable-next-line effecttsgo/prefer-effect-array -- This runs in the page, which does not have it.
          cells.flatMap((cell) => {
            const { height: high, top } = cell.getBoundingClientRect();
            return cell.checkVisibility() ? [Math.round(top + high / 2)] : [];
          }),
        ),
      );
      // The second is what a wide screen shows when it is enlarged to twice the size.
      for (const viewport of [
        { width: 390, height: 844 },
        { width: 640, height: 450 },
      ]) {
        yield* asked(() => page.setViewportSize(viewport));
        assert.isAtMost(yield* asked(() => page.evaluate(() => document.documentElement.scrollWidth)), viewport.width);
        const [name, ...beside] = yield* middles;
        assert.isNotEmpty(beside);
        for (const middle of beside) assert.closeTo(middle, name ?? 0, 2);
      }
    }).pipe(Effect.scoped),
  );

  it.effect("keep a filter that is set to something with a long name on a small screen", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      yield* asked(() => page.setViewportSize(narrow));
      yield* asked(() => page.goto(at("/admin/daily-work")));
      // The walk through all pages comes here only when the entry that it happens to open has such a task.
      // A run of all of the work, among which every task can be chosen.
      yield* asked(() => page.locator('main a[href*="open="]').filter({ hasText: "Daily work" }).first().click());
      yield* asked(() => page.waitForURL("**open=*"));
      yield* asked(() => page.goto(`${page.url()}&task=exchange_rates`, { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("button", { name: /European Central Bank/u }).waitFor());
      assert.isAtMost(yield* asked(() => page.evaluate(() => document.documentElement.scrollWidth)), narrow.width);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff act for a customer, and end it", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", staffEmail);
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/admin/customers")));
      yield* asked(() => page.getByRole("link", { name: "Lena Schmidt" }).first().click());
      yield* asked(() => page.getByRole("button", { name: "Act for this customer" }).click());
      yield* asked(() => page.waitForURL(`${url}/`));
      yield* asked(() => page.getByRole("heading", { name: "Waiting for you" }).waitFor());
      yield* asked(() => page.getByRole("button", { name: "Back to the customer" }).click());
      yield* asked(() => page.waitForURL("**/admin/customers/*"));
      yield* asked(() => page.goto(at("/account")));
      yield* asked(() => page.waitForURL(`**/login?next=${encodeURIComponent(at("/account"))}`));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("say whose something is, and what sticks to them, wherever something of a customer is shown", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { id } = yield* firstOf(office, `customers?search=${lena}`);
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      const kinds = [
        "services",
        "domains",
        "orders",
        "invoices",
        "transactions",
        "billables",
        "quotes",
        "disputes",
        "projects",
        "tickets",
      ];
      yield* Effect.forEach(kinds, (kind) =>
        Effect.gen(function* () {
          const record = yield* firstOf(office, `${kind}?customerId=${id}`);
          yield* asked(() => page.goto(at(`/admin/${kind}/${record.id}`), { waitUntil: "networkidle" }));
          yield* asked(() => page.getByText("Wants a call before anything").first().waitFor());
          const whose = page.locator("main .customer-line");
          yield* asked(() => whose.getByRole("link", { name: "Lena Schmidt" }).waitFor());
          yield* asked(() => whose.getByText("Active", { exact: true }).waitFor());
        }),
      );
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("keep the customer open beside one page after the other, and the way back to where one came from", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { id } = yield* firstOf(office, `customers?search=${lena}`);
      const page = yield* opened(office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize({ width: 1680, height: 1000 }));
      yield* asked(() => page.goto(at(`/admin/customers/${id}`), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("link", { name: "All services" }).click());
      const list = `**/admin/services?customerId=${id}`;
      yield* asked(() => page.waitForURL(list));
      const service = page.locator("main tbody th a").first();
      yield* asked(() => service.click());
      yield* asked(() => page.waitForURL("**/admin/services/*"));
      const beside = page.locator(".side").getByText(lena);
      yield* asked(() => page.getByRole("button", { name: "Show the customer beside the page" }).click());
      yield* asked(() => beside.waitFor());
      yield* asked(() => page.locator("main a[href*='/admin/orders/']").first().click());
      yield* asked(() => page.waitForURL("**/admin/orders/*"));
      yield* asked(() => beside.waitFor());
      yield* asked(() => page.goBack());
      yield* asked(() => page.goBack());
      yield* asked(() => page.waitForURL(list));
      yield* asked(() => service.waitFor());
      yield* asked(() => page.goBack());
      yield* asked(() => page.waitForURL(`**/admin/customers/${id}`));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff agree on a term with one press and take it back, and change one part of the details alone", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const { id } = yield* firstOf(office, `customers?search=${hanako}`);
      const page = yield* opened(office);
      const problems = listenTo(page);
      const sent = (end: string) =>
        asked(() =>
          page.waitForRequest((request) => request.method() === "PATCH" && String.endsWith(end)(request.url())),
        );
      yield* asked(() => page.goto(at(`/admin/customers/${id}`), { waitUntil: "networkidle" }));
      const term = page.getByRole("switch", { name: "Pays no late fees" });
      const [agreed] = yield* Effect.all([sent(`/${id}/terms`), asked(() => term.click())], {
        concurrency: "unbounded",
      });
      assert.deepStrictEqual(agreed.postDataJSON(), { lateFeeExempt: true });
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => page.getByText("Undone").waitFor());
      assert.isFalse(yield* asked(() => term.isChecked()));

      yield* asked(() => page.goto(at(`/admin/customers/${id}/profile`), { waitUntil: "networkidle" }));
      const change = Effect.fn("change")(function* (part: string, field: string, value: string) {
        yield* asked(() => page.locator(`main a[href*='edit=${part}']`).click());
        const front = page.locator("[aria-modal=true]");
        yield* asked(() => front.locator(`[name='${field}']`).fill(value));
        const [changed] = yield* Effect.all(
          [sent(`/${id}`), asked(() => front.locator("button[type=submit]").click())],
          { concurrency: "unbounded" },
        );
        yield* asked(() => page.waitForURL(`**/admin/customers/${id}/profile`));
        yield* asked(() => page.locator("main").getByText(value).first().waitFor());
        return changed.postDataJSON();
      });
      assert.hasAllKeys(yield* change("contact", "company", "山田商店"), ["name", "company", "phone"]);
      assert.hasAllKeys(yield* change("address", "address.lines", "渋谷区神南1-1-1"), ["address"]);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("propose no name that the search rules out, while new proposals are still on their way", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const page = yield* opened(yield* visitor(yield* browsers, { baseURL: url, locale: "en" }));
      const currency = { code: "EUR", decimals: 2 };
      const long = "tokyoramenshoponline.org";
      // What the registries would say is put in here, and proposals under a length are never answered.
      yield* asked(() =>
        page.route("**/api/store/domains?*", (route) => route.fulfill({ json: { currency, domains: [] } })),
      );
      yield* asked(() =>
        page.route("**/api/store/suggestions?*", (route) =>
          String.includes("longest=")(route.request().url())
            ? undefined
            : route.fulfill({
                json: { currency, domains: [{ name: long, state: "available", extension: null, premium: null }] },
              }),
        ),
      );
      yield* asked(() => page.goto(at("/domain-search"), { waitUntil: "networkidle" }));
      yield* asked(() => page.getByRole("textbox", { name: "A name, or a few words" }).fill("tokyo ramen shop"));
      yield* asked(() => page.getByRole("button", { name: "Search", exact: true }).click());
      const proposed = page.locator("main tbody").getByText(long, { exact: true });
      yield* asked(() => proposed.waitFor());
      yield* asked(() => page.getByRole("button", { name: "Length" }).click());
      yield* asked(() => page.getByRole("menuitemradio", { name: "Up to 10 characters", exact: true }).click());
      yield* asked(() => proposed.waitFor({ state: "detached", timeout: 5000 }));
    }).pipe(Effect.scoped),
  );

  it.effect("let someone sign in with a passkey, and with a recovery code on a device that has none", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      const page = yield* opened(context);
      const problems = listenTo(page);
      const devices = yield* asked(() => context.newCDPSession(page));
      yield* asked(() => devices.send("WebAuthn.enable"));
      const plugIn = asked(() =>
        devices.send("WebAuthn.addVirtualAuthenticator", {
          options: {
            protocol: "ctap2",
            transport: "internal",
            hasResidentKey: true,
            hasUserVerification: true,
            isUserVerified: true,
          },
        }),
      );
      const { authenticatorId } = yield* plugIn;
      // The page is left first: one that is still asking would find itself signed out, load itself again, and so take the
      // place of the page that comes next.
      const fresh = Effect.gen(function* () {
        yield* asked(() => page.goto("about:blank"));
        yield* asked(() => context.clearCookies());
        yield* asked(() => page.goto(at("/login"), { waitUntil: "networkidle" }));
      });

      yield* signIn(context, url, "customer", joao);
      yield* asked(() => page.goto(at("/account/security"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main a[href*='edit=passkeys']").click());
      const front = page.locator("[aria-modal=true]");
      yield* asked(() => front.locator("[name=name]").fill("Work laptop"));
      yield* asked(() => front.locator("button[type=submit]").click());
      const code = yield* asked(() => front.locator("li code").first().innerText());
      // Once the codes are kept, the list says what is different now.
      yield* asked(() => front.locator("button:has-text('Guardei')").click());
      yield* asked(() => page.waitForURL(`${url}/account/security`));
      yield* asked(() => page.locator("main a[href*='edit=passkeys']", { hasText: "Work laptop" }).waitFor());

      yield* fresh;
      yield* asked(() => page.getByRole("button", { name: "Sign in with a passkey" }).click());
      yield* asked(() => page.waitForURL(`${url}/`));

      yield* fresh;
      yield* asked(() => devices.send("WebAuthn.removeVirtualAuthenticator", { authenticatorId }));
      yield* plugIn;
      yield* asked(() => page.locator("main [name=email]").fill(joao));
      yield* asked(() => page.locator("main [name=password]").fill(password));
      yield* asked(() => page.locator("main form button[type=submit]").click());
      yield* asked(() => page.getByText("No passkey was used.").waitFor());
      yield* send(page, { code }, `${url}/`);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let an owner invite somebody with one address and one choice", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "customer", lena);
      const page = yield* opened(context);
      const problems = listenTo(page);
      yield* asked(() => page.goto(at("/account/contacts"), { waitUntil: "networkidle" }));
      yield* asked(() => page.locator("main a[href*='edit=invite']").click());
      const front = page.locator("[aria-modal=true]");
      yield* asked(() => front.locator("[name=email]").fill("somebody.with.a.long.name@example.com"));
      yield* asked(() => front.getByRole("radio").first().click());
      yield* asked(() => front.locator("button[type=submit]").click());
      yield* asked(() => page.waitForURL(`${url}/account/contacts`));
      yield* asked(() => page.locator("main").getByText("somebody.with.a.long.name@example.com").first().waitFor());
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("ask who came in by a link who they are, before they do what weighs much", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const page = yield* opened(yield* visitor(browser, { baseURL: url, locale: "en" }));
      const entry = yield* entryOf();
      yield* asked(() => page.goto(entry));
      yield* asked(() => page.waitForURL("**/invoices"));
      yield* asked(() => page.goto(at("/account?edit=entryLinks"), { waitUntil: "networkidle" }));
      const choice = page.locator("[aria-modal=true] form:has([role=checkbox])");
      const save = asked(() => choice.locator("button[type=submit]").click());
      const dialog = page.locator("[aria-modal=true]:has([name=password])");
      const allowed = choice.getByRole("checkbox");
      const before = yield* asked(() => allowed.isChecked());
      yield* asked(() => allowed.setChecked(!before));
      const confirming = (shown: string) =>
        Effect.andThen(
          asked(() => dialog.locator("[name=password]").fill(shown)),
          asked(() => dialog.locator("button[type=submit]").click()),
        );
      yield* save;
      yield* asked(() => dialog.getByRole("button", { name: "Abbrechen" }).click());
      yield* asked(() => choice.getByRole("alert").waitFor());
      assert.strictEqual(yield* asked(() => allowed.isChecked()), !before);
      yield* save;
      yield* confirming("something else");
      yield* asked(() => dialog.getByRole("alert").waitFor());
      yield* confirming(password);
      yield* asked(() => page.waitForURL(`${url}/account`));
      // From now on they are the person whom the link was made for.
      yield* asked(() => page.goto(at("/account/security")));
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Anmeldung und Sicherheit" }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("show staff what they need first, on a page that asks and announces nothing", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const card = (name: string) => page.getByRole("region", { name, exact: true });
      yield* asked(() => page.setViewportSize({ width: 1280, height: 900 }));
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* settled(page);
      const needed = [
        card("Waiting for someone"),
        card("For you").getByRole("link", { name: "Umlaute im Domainnamen" }).first(),
        card("For you").getByRole("checkbox", { name: "“Order two disks for the storage server” is done" }),
        ...(yield* asked(() => card("Orders and income").locator(".chart").all())),
      ];
      assert.isAtLeast(needed.length, 5);
      const bottoms = yield* Effect.forEach(needed, bottomOf);
      assert.deepStrictEqual(
        Array.filter(bottoms, (bottom) => bottom > 900),
        [],
      );
      assert.strictEqual(yield* asked(() => page.locator("[role=dialog]:visible").count()), 0);
      // Of the income somebody who hears the page learns the same as somebody who sees the arrow.
      yield* asked(() =>
        card("Income")
          .getByText(/than before|as before|nothing before/iu)
          .first()
          .waitFor(),
      );

      yield* asked(() => page.setViewportSize({ width: 1600, height: 900 }));
      const widthOf = (selector: string) => asked(() => page.locator(selector).evaluate((found) => found.clientWidth));
      assert.isAtLeast((yield* widthOf(".overview")) / (yield* widthOf("main")), 0.9);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("let staff arrange their first page where its cards are, with a keyboard as well", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      const names = asked(() => page.locator(".overview > section > header h2").allInnerTexts());
      const pick = (menu: string, entry: string) =>
        asked(() => page.getByRole("button", { name: menu, exact: true }).focus()).pipe(
          Effect.andThen(asked(() => page.keyboard.press("Enter"))),
          Effect.andThen(asked(() => page.getByRole("menuitem", { name: entry, exact: true }).focus())),
          Effect.andThen(asked(() => page.keyboard.press("Enter"))),
        );
      const board = page.getByRole("region", { name: "Board", exact: true });
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      const before = yield* names;
      assert.deepStrictEqual(Array.take(before, 2), ["Waiting for someone", "For you"]);

      yield* pick("Arrange “For you”", "Move earlier");
      yield* asked(() => page.getByText("For you is now at place 1 of").waitFor());
      yield* asked(() => page.locator(".overview > section:first-child", { hasText: "For you" }).waitFor());
      const focused = asked(() => page.evaluate(() => document.activeElement?.getAttribute("aria-label")));
      assert.strictEqual(yield* focused, "Arrange “For you”");
      yield* pick("Arrange “Board”", "Fold");
      yield* asked(() => board.getByRole("link").waitFor({ state: "detached" }));
      yield* pick("Arrange “Servers”", "Hide");
      yield* asked(() => page.getByRole("region", { name: "Servers", exact: true }).waitFor({ state: "detached" }));

      // It is the same page all the time, and it is kept.
      assert.strictEqual(new URL(page.url()).pathname, at("/admin"));
      yield* asked(() => page.reload({ waitUntil: "networkidle" }));
      const after = yield* names;
      assert.deepStrictEqual(Array.take(after, 2), ["For you", "Waiting for someone"]);
      assert.notInclude(after, "Servers");
      assert.strictEqual(yield* asked(() => board.getByRole("link").count()), 0);
      yield* asked(() => page.getByRole("button", { name: "Unfold “Board”" }).click());
      yield* asked(() => board.getByRole("link").first().waitFor());
      yield* pick("Arrange this page", "Show “Servers”");
      yield* asked(() => page.getByRole("region", { name: "Servers", exact: true }).waitFor());

      yield* pick("Arrange this page", "As my role has it");
      yield* asked(() => page.getByText("This page is as your role has it.").waitFor());
      yield* asked(() => page.locator(".overview > section:first-child", { hasText: "Waiting for someone" }).waitFor());
      assert.deepStrictEqual(yield* names, before);
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("tick off a to-do on the first page, and take that back", () =>
    Effect.gen(function* () {
      const office = yield* Office;
      const page = yield* opened(office);
      const title = "Renew the contract with the data centre";
      const box = page.getByRole("checkbox", { name: `“${title}” is done` });
      const isPending = Effect.gen(function* () {
        const response = yield* asked(() => office.request.get(at("/api/staff/todos?status=pending")));
        return String.includes(title)(yield* asked(() => response.text()));
      });
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      yield* asked(() => box.click());
      yield* asked(() => page.getByText("Done.", { exact: true }).waitFor());
      yield* asked(() => box.waitFor({ state: "detached" }));
      assert.isFalse(yield* isPending);
      yield* asked(() => page.getByRole("button", { name: "Undo" }).click());
      yield* asked(() => box.waitFor());
      assert.isFalse(yield* asked(() => box.isChecked()));
      // It waits again, as it did before.
      assert.isTrue(yield* isPending);
    }).pipe(Effect.scoped),
  );

  it.effect("give a colleague the first page that their role has, with nothing that is for others", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const office = yield* Office;
      const Roles = Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String }));
      const listed = yield* asked(() => office.request.get(at("/api/staff/roles")));
      const roles = yield* Schema.decodeUnknownEffect(Roles)(yield* asked(() => listed.json()));
      const support = yield* Effect.fromOption(Array.findFirst(roles, ({ name }) => name === "Support"));
      const note = { title: "Phone rota", text: "", hue: null, readers: [support.id], editors: [] };
      const headers = { "sec-fetch-site": "same-origin" };
      yield* asked(() => office.request.post(at("/api/staff/board"), { headers, data: note }));

      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      yield* signIn(context, url, "staff", "grace@example.com");
      const theirs = yield* opened(context);
      yield* asked(() => theirs.goto(at("/admin"), { waitUntil: "networkidle" }));
      assert.deepStrictEqual(yield* asked(() => theirs.locator(".overview > section > header h2").allInnerTexts()), [
        "For you",
        "Board",
        "Waiting for someone",
        "Customers online",
        "Staff online",
      ]);
      yield* asked(() => theirs.getByRole("heading", { name: "Phone rota" }).waitFor());
      // It is assigned to a colleague, and it was the colleague who was named in it.
      assert.strictEqual(yield* timesForYou(theirs), 0);

      const page = yield* opened(office);
      yield* asked(() => page.goto(at("/admin"), { waitUntil: "networkidle" }));
      assert.strictEqual(yield* timesForYou(page), 2);
      assert.strictEqual(yield* asked(() => page.getByRole("heading", { name: "Phone rota" }).count()), 0);
      yield* asked(() => page.getByRole("heading", { name: "Telephone" }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("tick at a line by hand what the operator has decided about taxes", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const forProspect = asked(() => page.getByRole("combobox").first().click()).pipe(
        Effect.andThen(asked(() => page.getByRole("option").last().click())),
      );
      const taxed = page.getByLabel("Taxed", { exact: true });
      yield* asked(() => page.goto(at("/admin/quotes/new")));
      yield* forProspect;
      assert.isTrue(yield* asked(() => taxed.isChecked()));
      yield* asked(() => page.goto(at("/admin/settings/taxes")));
      yield* asked(() => page.getByLabel("Tax lines written by hand").uncheck());
      yield* asked(() => page.getByRole("button", { name: "Save" }).click());
      yield* asked(() => page.getByText("Saved").waitFor());
      yield* asked(() => page.goto(at("/admin/quotes/new")));
      yield* forProspect;
      assert.isFalse(yield* asked(() => taxed.isChecked()));
      yield* asked(() => page.getByRole("button", { name: "Add a line" }).click());
      assert.isFalse(yield* asked(() => taxed.last().isChecked()));
    }).pipe(Effect.scoped),
  );

  it.effect("make a key for a program by one choice, with a call that works at once", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const problems = listenTo(page);
      yield* asked(() => page.setViewportSize(wide));
      yield* asked(() => page.goto(at("/admin/profile/keys")));
      yield* asked(() => page.getByRole("link", { name: "New key" }).click());
      yield* asked(() => page.waitForURL("**/keys/new"));
      yield* asked(() => page.getByLabel("What is it for?").fill("Website"));
      // All of it is in view as long as nobody opens what goes beyond.
      assert.strictEqual(yield* asked(() => page.evaluate(() => document.documentElement.scrollHeight)), wide.height);
      const readOnly = page.getByRole("radio", { name: "Read only" });
      const billing = page.getByRole("radiogroup", { name: "Billing" });
      const level = (name: string) => billing.getByRole("radio", { name });
      assert.isTrue(yield* asked(() => level("Nothing").isChecked()));
      yield* asked(() => readOnly.click());
      assert.isTrue(yield* asked(() => level("See").isChecked()));
      yield* asked(() => page.locator("summary", { hasText: "Billing" }).click());
      yield* asked(() => page.getByLabel("Refund payments").check());
      yield* asked(() => level("Change").click());
      // What goes further is said where it is closed, too, and is gone with the change.
      yield* asked(() => page.locator("summary", { hasText: "Refund payments" }).waitFor());
      assert.isFalse(yield* asked(() => readOnly.isChecked()));
      yield* asked(() => level("See").click());
      assert.isTrue(yield* asked(() => readOnly.isChecked()));
      yield* asked(() => page.getByRole("button", { name: "Create the key" }).click());

      const command = page.locator("code", { hasText: "curl" }).locator(".copyable > span").first();
      const [, authorization = "", address = ""] =
        /^curl --header "Authorization: (.+)" (\S+)$/.exec(yield* asked(() => command.innerText())) ?? [];
      const client = yield* HttpClient.HttpClient;
      assert.strictEqual((yield* client.get(address, { headers: { authorization } })).status, 200);
      const { href } = new URL(at("/api/staff/todos"), address);
      assert.strictEqual((yield* client.post(href, { headers: { authorization } })).status, 403);

      yield* asked(() => page.getByRole("link", { name: "I have copied it" }).click());
      yield* asked(() => page.getByRole("rowheader", { name: "Website", exact: true }).waitFor());
      // Whoever goes back does not find it any more.
      yield* asked(() => page.goBack());
      yield* asked(() => page.getByLabel("What is it for?").waitFor());
      assert.notInclude(yield* asked(() => page.content()), String.takeRight(20)(authorization));
      assert.deepStrictEqual(problems, []);
    }).pipe(Effect.scoped),
  );

  it.effect("offer what a mail can say to those who type a brace", () =>
    Effect.gen(function* () {
      const page = yield* opened(yield* Office);
      const text = page.getByRole("textbox", { name: "Text" });
      const { keyboard } = page;
      yield* asked(() => page.goto(at("/admin/mail-templates/InvoiceCreated"), { waitUntil: "networkidle" }));
      yield* asked(() => text.fill("Pay by "));
      yield* asked(() => text.press("End"));
      yield* asked(() => keyboard.type("{due"));
      yield* asked(() => page.getByRole("option", { name: "Due date" }).waitFor());
      yield* asked(() => keyboard.press("Enter"));
      yield* asked(() => keyboard.type(", in all "));
      yield* asked(() => page.getByRole("button", { name: "Total" }).click());
      assert.strictEqual(yield* asked(() => text.inputValue()), "Pay by {{dueOn}}, in all {{total}}");
      // What has been typed is not lost between the keys, and shows at once how it arrives.
      const arrived = page.frameLocator("iframe").locator("p");
      yield* asked(() => arrived.filter({ hasText: /^Pay by [^{]+, in all [^{]+$/ }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("are asked for as a whole when an update has replaced their scripts", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
      const page = yield* opened(context);
      yield* asked(() => page.goto(at("/store"), { waitUntil: "networkidle" }));
      yield* asked(() => context.route("**/Help-*.js", (route) => route.fulfill({ status: 404 }), { times: 1 }));
      yield* asked(() =>
        page
          .locator(`a[href='${at("/help")}']`)
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("heading", { level: 1, name: "Help" }).waitFor());
      yield* asked(() => context.route("**/News-*.js", (route) => route.fulfill({ status: 404 })));
      yield* asked(() =>
        page
          .locator(`a[href='${at("/news")}']`)
          .first()
          .click(),
      );
      yield* asked(() => page.getByRole("link", { name: "Try again" }).waitFor());
    }).pipe(Effect.scoped),
  );

  it.effect("show the time of the reader's place from the first page on", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      // Far from the operator, so that the first page is only right when it is made again in this time.
      const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en", timezoneId: "Pacific/Honolulu" });
      const page = yield* opened(context);
      const shown = Effect.andThen(
        asked(() => page.goto(at("/news"), { waitUntil: "networkidle" })),
        asked(() => page.locator("main").innerText()),
      );
      const first = yield* shown;
      assert.strictEqual(first, yield* shown);
    }).pipe(Effect.scoped),
  );

  it.effect("stay as they are when a browser sends their form by itself, and lead to no other site", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const client = yield* HttpClient.HttpClient;
      const sent = (page: string, from: string) =>
        Effect.map(client.post(`${url}${page}`, { headers: { "sec-fetch-site": from } }), ({ headers, status }) => [
          status,
          headers["location"],
        ]);
      assert.deepStrictEqual(yield* sent("/login?next=/services", "same-origin"), [204, undefined]);
      // Whoever comes back from a payment is sent here by the form of another site.
      assert.deepStrictEqual(yield* sent("/login?next=/services", "cross-site"), [303, at("/login?next=/services")]);
      assert.deepStrictEqual(yield* sent("//evil.example/", "cross-site"), [303, at("//evil.example/")]);
    }),
  );

  it.effect("come with scripts and styles that the build has compressed, for whoever can read them", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const client = yield* HttpClient.HttpClient;
      const page = yield* Effect.flatMap(client.get(`${url}/login`), ({ text }) => text);
      const files = Array.map(
        Array.fromIterable(String.matchAll(/(?:src|href)="[^"]*(\/assets\/[^"]*\.(?:js|css))"/g)(page)),
        ([, file = ""]) => file,
      );
      assert.isAbove(files.length, 1);
      const asking = (file: string, coding: string) =>
        Effect.gen(function* () {
          const answer = yield* client.get(`${url}${file}`, { headers: { "accept-encoding": coding } });
          return { answer, body: Buffer.from(yield* answer.arrayBuffer) };
        });
      yield* Effect.forEach(files, (file) =>
        Effect.gen(function* () {
          const plain = yield* asking(file, "identity");
          const small = yield* asking(file, "gzip, br");
          assert.strictEqual(small.answer.headers["content-encoding"], "br", file);
          assert.strictEqual(small.answer.headers["vary"], "Accept-Encoding", file);
          assert.strictEqual(small.answer.headers["content-type"], plain.answer.headers["content-type"], file);
          assert.deepStrictEqual(zlib.brotliDecompressSync(small.body), plain.body, file);
          const refusing = yield* asking(file, "br;q=0");
          assert.isUndefined(refusing.answer.headers["content-encoding"], file);
        }),
      );
    }),
  );

  it.effect("show everyone their own, however many ask at once", () =>
    Effect.gen(function* () {
      const { url } = yield* Installation;
      const browser = yield* browsers;
      const people = yield* Effect.forEach([lena, hanako], (email) =>
        Effect.gen(function* () {
          const context = yield* visitor(browser, { baseURL: url, locale: "en" });
          yield* signIn(context, url, "customer", email);
          return { context, email };
        }),
      );
      const seen = yield* Effect.forEach(
        Array.flatten(Array.replicate(people, 20)),
        ({ context, email }) =>
          Effect.map(
            Effect.flatMap(
              asked(() => context.request.get(at("/account/security"))),
              (response) => asked(() => response.text()),
            ),
            (page) => ({ email, shown: Array.filter([lena, hanako], (each) => String.includes(each)(page)) }),
          ),
        { concurrency: "unbounded" },
      );
      assert.deepStrictEqual(
        seen,
        Array.map(seen, ({ email }) => ({ email, shown: [email] })),
      );
    }),
  );

  it.effect(
    "let someone look at everything who may change nothing, and offer them nothing else",
    () =>
      Effect.gen(function* () {
        const { recover, url } = yield* Installation;
        const office = yield* open(url);
        yield* enter(office, "staff", staffEmail);
        const { admins } = office.staff;
        const roleId = yield* admins.addRole({
          payload: yield* given(RoleInput, { name: "Auditors", permissions: looking }),
        });
        const email = "nia@example.com";
        yield* admins.add({
          payload: yield* given(AdminInput, {
            name: "Nia",
            email,
            language: "en",
            timeZone: null,
            notices: [],
            roleId,
            departments: [],
            disabled: false,
          }),
        });
        const token = String.split(String.trim(yield* recover(email)), "/").at(-1) ?? "";
        yield* office.shared.entrance.resetPassword({
          payload: yield* given(PasswordReset, { token: Redacted.make(token), password: Redacted.make(password) }),
        });
        const context = yield* visitor(yield* browsers, { baseURL: url, locale: "en" });
        yield* signIn(context, url, "staff", email);
        const { offering, problems } = yield* walk(context, StaffRoute, [at("/admin")]);
        assert.deepStrictEqual(problems, []);
        // They see what is agreed with a customer all the same.
        const { id } = yield* firstOf(context, `customers?search=${lena}`);
        const page = yield* opened(context);
        yield* asked(() => page.goto(at(`/admin/customers/${id}`), { waitUntil: "networkidle" }));
        assert.strictEqual(yield* asked(() => page.getByRole("switch").count()), 8);
        assert.strictEqual(yield* asked(() => page.locator("[role=switch][aria-readonly=true]").count()), 8);
        // These are about themselves, and the planning of their own work, which every colleague does. Whoever sees what
        // payment providers hold also has them asked anew, which changes nothing there.
        assert.deepStrictEqual(offering, [
          "Balances",
          "Board",
          "Calendar",
          "NewKey",
          "Notebook",
          "Profile",
          "Security",
          "Todos",
        ]);
      }),
    { timeout: walking },
  );

  it.effect(
    "for staff",
    () =>
      Effect.gen(function* () {
        const { url } = yield* Installation;
        const browser = yield* browsers;
        const strangers = yield* walk(yield* visitor(browser, { baseURL: url, locale: "en" }), StaffRoute, [
          at("/admin/login"),
        ]);
        const context = yield* visitor(browser, { baseURL: url, locale: "en" });
        yield* signIn(context, url, "staff", staffEmail);
        // What can be done with a service depends on whether it runs, and other tests order some that do not yet.
        const { id } = yield* firstOf(context, "services?status=active");
        const staff = yield* walk(context, StaffRoute, [
          at(`/admin/services/${id}`),
          at("/admin"),
          at("/admin/search?q=lena"),
        ]);
        assert.deepStrictEqual([...strangers.problems, ...staff.problems], []);
        // Only the server tells where it is set up, and `Updating.test.ts` goes there.
        assert.deepStrictEqual(Array.intersection(strangers.unseen, staff.unseen), ["Installation", "NotFound"]);
      }),
    { timeout: walking },
  );
});
