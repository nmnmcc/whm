/** The tests: who visits which pages, in an order that is the same for every system and in every run. */
import { Array, Effect, Iterable, Order, Random } from "effect";

import type { Cores, TestName } from "./Results.ts";
import { amounts, type Headers, type Page, type Running, visitors } from "./Side.ts";

export interface Visit {
  /** Visits with the same number are those of one person. */
  readonly visitor: number;
  readonly headers: Headers;
  readonly page: Page;
}

export interface Test {
  readonly name: TestName;
  /** How many pages are asked for at the same time. */
  readonly visitors: number;
  /** Visits that do not count, so that what is compiled, connected or loaded only once is when the others begin. */
  readonly warmUp: Iterable<Visit>;
  readonly visits: Iterable<Visit>;
  /** In seconds, how long visits count. */
  readonly seconds: number;
  /** Whether invoices change at the same time. */
  readonly changing: boolean;
}

/** In seconds. The mixed day takes longer, as its pages differ more. */
export const warmUp = 10;
export const measured = 8;
export const mixedDay = 15;

/** All customers, mixed up in the same way each time. */
export const customers = Random.withSeed(Random.shuffle(Array.range(1, amounts.customers)), "customers");
const someCustomer = Random.nextIntBetween(1, amounts.customers);

/** The visits of several people at once. Each keeps their order, but those of others come between them. */
const interleaved = Effect.fnUntraced(function* (people: ReadonlyArray<ReadonlyArray<Visit>>) {
  const timed = yield* Effect.forEach(people, (visits) =>
    Effect.map(
      Effect.forEach(visits, () => Random.next),
      (times) => Array.zip(Array.sort(times, Order.Number), visits),
    ),
  );
  return Array.map(
    Array.sortWith(Array.flatten(timed), ([time]) => time, Order.Number),
    ([, visit]) => visit,
  );
});

const someone = (headers: Headers, page: Page) =>
  Effect.map(Random.nextInt, (number): Visit => ({ visitor: Math.abs(number), headers, page }));

/**
 * Of 40 pages, 16 are for visitors who are not signed in, 18 for customers, and
 * 6 for staff and programs. Except for customers everyone is someone else each
 * time, although the staff share one name.
 */
const moment = Effect.fnUntraced(function* ({ customer, pages, program, staff }: Running) {
  const strangers = yield* Effect.replicateEffect(
    Effect.flatMap(Random.choice([pages.front, pages.store, pages.store, pages.signIn, pages.signIn]), (page) =>
      someone({}, page),
    ),
    16,
  );
  const signedIn = yield* Effect.forEach([[], [], [pages.store], [pages.store]], (afterwards) =>
    Effect.map(someCustomer, (visitor) =>
      Array.map(
        [pages.home(visitor), pages.invoices(visitor), pages.invoice(visitor), pages.home(visitor), ...afterwards],
        (page): Visit => ({ visitor, headers: customer(visitor), page }),
      ),
    ),
  );
  const others = yield* Effect.replicateEffect(
    Effect.all([
      someone(staff, pages.customers),
      Effect.flatMap(someCustomer, (found) => someone(staff, pages.customer(found))),
      Effect.flatMap(someCustomer, (found) => someone(program, pages.customerInApi(found))),
    ]),
    2,
  );
  return yield* interleaved([...signedIn, ...Array.map([...strangers, ...Array.flatten(others)], (visit) => [visit])]);
});

const mixed = Effect.fnUntraced(function* (running: Running, cores: Cores) {
  const day = (moments: number) => Effect.map(Effect.replicateEffect(moment(running), moments), Array.flatten);
  const test: Test = {
    name: "mixed day",
    visitors: visitors[cores],
    // Both are more than anyone can answer in the time.
    warmUp: yield* day(1500),
    visits: yield* day(3000),
    seconds: mixedDay,
    changing: true,
  };
  return test;
}, Random.withSeed("day"));

const asStranger = (page: Page): Visit => ({ visitor: 0, headers: {}, page });

/** Every test for one core. */
const each = Effect.fnUntraced(function* (running: Running) {
  const { customer, pages, program, staff } = running;
  // Those who are alone come last, and find nothing that others have asked for before.
  const [crowd, alone] = Array.splitAt(yield* customers, amounts.customers * 0.8);

  const usual = { visitors: visitors[1], seconds: measured, changing: false };
  const once = (name: TestName, people: ReadonlyArray<number>, visit: (customer: number) => Visit): Test => {
    const [before, counted] = Array.splitAt(people, people.length / 2);
    return { ...usual, name, warmUp: Array.map(before, visit), visits: Array.map(counted, visit) };
  };
  const again = (name: TestName, visit: Visit): Test => {
    const visits = Iterable.forever([visit]);
    return { ...usual, name, warmUp: visits, visits };
  };

  const asStaff = (page: Page): Visit => ({ visitor: 0, headers: staff, page });
  const asProgram = (page: Page): Visit => ({ visitor: 0, headers: program, page });
  const asCustomer =
    (page: (customer: number) => Page) =>
    (visitor: number): Visit => ({
      visitor,
      headers: customer(visitor),
      page: page(visitor),
    });

  return [
    again("sign-in page", asStranger(pages.signIn)),
    again("store", asStranger(pages.store)),
    once("first home", crowd, asCustomer(pages.home)),
    once("first invoices", crowd, asCustomer(pages.invoices)),
    once("first invoice", crowd, asCustomer(pages.invoice)),
    once("first customer (staff)", crowd, (found) => asStaff(pages.customer(found))),
    once("first customer (API)", crowd, (found) => asProgram(pages.customerInApi(found))),
    again("repeated home", asCustomer(pages.home)(1)),
    again("repeated invoice", asCustomer(pages.invoice)(1)),
    again("repeated customers (staff)", asStaff(pages.customers)),
    again("repeated customer (API)", asProgram(pages.customerInApi(1))),
    { ...once("solo home", alone, asCustomer(pages.home)), visitors: 1 },
    { ...again("solo store", asStranger(pages.store)), visitors: 1 },
    { ...once("solo customer (staff)", alone, (found) => asStaff(pages.customer(found))), visitors: 1 },
  ];
});

/**
 * Eight cores have the mixed day only. The visitors have one core to think with,
 * which is enough for pages that have to be made, but not for repeated ones.
 */
export const of = Effect.fn("Tests.of")(function* (running: Running, cores: Cores) {
  const day = yield* mixed(running, cores);
  return cores === 1 ? [...(yield* each(running)), day] : [day];
});
