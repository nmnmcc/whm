/** What the benchmark found out, for the manual and the first page. The figures come from its last results and from nowhere else. */
import { Array, Data, Effect, FileSystem, Number, Option, Order, Path, pipe, Schema, String } from "effect";
import { type Html, Markdown } from "effect/ui/html";

import { type Cores, Results, type SideName, type TestName } from "../../bench/Results.ts";

const directory = "bench/results";

/** The results that were published last. Their files have the names of their days. */
export const latest = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = Array.filter(yield* fs.readDirectory(directory), String.endsWith(".json"));
  const last = yield* Effect.fromOption(Array.last(Array.sort(files, Order.String)));
  return yield* Schema.decodeEffect(Schema.fromJsonString(Results))(
    yield* fs.readFileString(path.join(directory, last)),
  );
});

const names: Record<SideName, string> = { wsctl: "wsctl", paymenter: "Paymenter", fossbilling: "FOSSBilling" };

interface Bar {
  readonly side: SideName;
  readonly value: number;
}

/** How many answers each side gives in a second, or how long someone waits for one who is alone. */
const measured = (
  { measurements }: Results,
  cores: Cores,
  test: TestName,
  figure: "p50" | "perSecond" = "perSecond",
): ReadonlyArray<Bar> =>
  pipe(
    measurements,
    Array.filter((each) => each.cores === cores && each.test === test),
    Array.map((each) => ({ side: each.side, value: each[figure] })),
  );

/** The first page says something that the figures do not bear out, so it cannot be published. */
export class Disproved extends Data.TaggedError("Disproved")<{ readonly message: string }> {}

/**
 * How many pages of a mixed day each side answers in a second, on one core. The first page says that wsctl is more than
 * ten times as fast as the others, so nothing comes out of figures that say something else.
 */
export const race = Effect.fn("Comparison.race")(function* (results: Results) {
  const found = measured(results, 1, "mixed day");
  const others = Array.filter(found, ({ side }) => side !== "wsctl");
  const ours = Array.findFirst(
    found,
    ({ side, value }) =>
      side === "wsctl" &&
      Array.isReadonlyArrayNonEmpty(others) &&
      Array.every(others, (other) => value > 10 * other.value),
  );
  if (Option.isNone(ours)) {
    return yield* new Disproved({
      message: `By the results of ${results.date}, wsctl is not more than ten times as fast as the others on a mixed day.`,
    });
  }
  return Array.map(found, ({ side, value }) => ({ side, value, share: value / ours.value.value }));
});
export type Race = Effect.Success<ReturnType<typeof race>>;

/** One table for each thing that was measured. Its bars all have the same scale, and their numbers stand beside them. */
const bars = <M>(h: Html.H<M>, caption: string, write: (value: number) => string, found: ReadonlyArray<Bar>) => {
  const most = Array.reduce(found, 0, (before, { value }) => Number.max(before, value));
  return h.table
    .class("bars")
    .children(
      h.caption(caption),
      h.tbody(
        ...Array.map(found, ({ side, value }) =>
          h.tr
            .class(side === "wsctl" ? "ours" : "")
            .children(
              h.th.attr("scope", "row").children(names[side]),
              h.td.attr("aria-hidden", "true").children(h.span.style({ inlineSize: `${(100 * value) / most}%` })),
              h.td.class("number").children(write(value)),
            ),
        ),
      ),
    );
};

/** What was asked for, in the words of the manual. */
const Kind = Schema.Literals(["first", "repeated", "solo", "mixed"]);
type Kind = typeof Kind.Type;
const tests: Record<Kind, ReadonlyArray<readonly [TestName, string]>> = {
  first: [
    ["first home", "The home page of a customer"],
    ["first invoices", "The list of their invoices"],
    ["first invoice", "One invoice"],
    ["first customer (staff)", "A customer, as staff see them"],
    ["first customer (API)", "A customer, as a program sees them"],
  ],
  repeated: [
    ["repeated home", "The home page of a customer"],
    ["repeated invoice", "One invoice"],
    ["repeated customers (staff)", "The list of customers, as staff see it"],
    ["repeated customer (API)", "A customer, as a program sees them"],
    ["sign-in page", "The page to sign in"],
    ["store", "The store"],
  ],
  solo: [
    ["solo home", "The home page of a customer"],
    ["solo store", "The store"],
    ["solo customer (staff)", "A customer, as staff see them"],
  ],
  mixed: [["mixed day", "All of it at once, while five invoices change in each second"]],
};

/** What a guide can have in it besides text. */
export const islands = {
  Comparison: Schema.Struct({
    tests: Kind,
    cores: Schema.Literal("8").pipe(Schema.optionalKey),
  }),
  Conditions: Schema.Struct({}),
};

const english = new Intl.NumberFormat("en", { maximumSignificantDigits: 3 });

/** A commit as people write it, and whether there was something in the tree that it does not have. */
const shortened = (commit: string): string =>
  `${String.slice(0, 7)(commit)}${String.endsWith("-dirty")(commit) ? " with changes" : ""}`;

export const views = <M>(results: Results): Markdown.Islands<M> =>
  Markdown.islandsFor(islands, {
    Comparison: (h: Html.H<M>, { cores, tests: wanted }) =>
      h.div
        .class("comparison")
        .children(
          Array.map(tests[wanted], ([test, caption]) =>
            wanted === "solo"
              ? bars(h, caption, (value) => `${english.format(value)} ms`, measured(results, 1, test, "p50"))
              : bars(
                  h,
                  caption,
                  (value) => `${english.format(value)} / s`,
                  measured(results, cores === "8" ? 8 : 1, test),
                ),
          ),
        ),
    Conditions: (h: Html.H<M>) => {
      const { commit, date, machine, settings, sides } = results;
      return h.ul.children(
        h.li(`${date}, on ${machine.processor} with ${machine.cores} cores and ${machine.memory} GB of memory.`),
        h.li(
          `${english.format(settings.customers)} customers, ${english.format(settings.services)} services and ` +
            `${english.format(settings.invoices)} invoices, the same for all.`,
        ),
        h.li(settings.rounds === 1 ? "One round." : `The median of ${settings.rounds} rounds.`),
        ...Array.map(sides, ({ database, runtime, side, version }) =>
          h.li(`${names[side]} ${side === "wsctl" ? shortened(commit) : version}, on ${runtime} and ${database}.`),
        ),
      );
    },
  });
