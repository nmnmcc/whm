/** How a connection is shown wherever there is one: its name, its place, its state and its last days. */
import { Array, DateTime, Duration, Option } from "effect";
import type { Html } from "effect/ui/html";

import { Day, type Mood, Moment, Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { type AccountStanding, type ConnectionDay, type ConnectionState, ConnectionView } from "#domain/Connections";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { modulePlace } from "../../Links.ts";
import { StaffRoute } from "../../routes.ts";
import { serviceLabel } from "./MailAccountForm.ts";

const What = ConnectionView.fields.what;
type What = typeof What.Type;

export const nameOf = ({ translate }: Wording, what: What): string =>
  What.match(what, {
    Module: ({ label }) => translate(label),
    Mail: ({ address }) => address,
    Hook: ({ name }) => name,
    SignIn: ({ name }) => name,
    Application: ({ name }) => name,
  });

/** Who is behind it. */
export const serviceOf = ({ messages, translate }: Wording, texts: StaffTexts, what: What): string =>
  What.match(what, {
    Module: ({ label }) => translate(label),
    Mail: ({ service }) => serviceLabel(texts, service),
    Hook: ({ channel }) => texts.hooks.channels[channel],
    SignIn: ({ kind }) => messages.vocabulary.providerKind[kind],
    Application: () => texts.connections.application,
  });

/** What a mail account is there for. */
export const usesOf = ({ connections: { uses } }: StaffTexts, what: What): ReadonlyArray<string> =>
  what._tag === "Mail" ? [...(what.sends ? [uses.sends] : []), ...(what.reads ? [uses.reads] : [])] : [];

/** Its page. */
export const placeOf = (what: What): string =>
  What.match(what, {
    Module: ({ kind, name }) => modulePlace[kind](name).href,
    Mail: ({ id }) => StaffRoute.MailAccount.href({ params: { id } }),
    Hook: ({ id }) => StaffRoute.Hook.href({ params: { id } }),
    SignIn: ({ id }) => StaffRoute.IdentityProvider.href({ params: { id } }),
    Application: ({ id }) => StaffRoute.Application.href({ params: { id } }),
  });

const moods = { good: "good", failing: "bad", ending: "warn", waits: "warn", off: "quiet" } as const satisfies Readonly<
  Record<ConnectionState, Mood>
>;

/** Its state, and what the other system says if it does not work, or until when it will. */
export const State = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { connections: own }: StaffTexts,
  { secretEndsOn, state, trouble }: Pick<ConnectionView, "secretEndsOn" | "state" | "trouble">,
) =>
  h.div.children(
    Status(h, moods[state], own.states[state]),
    state === "failing" && trouble !== null && h.div.class("faint small").children(trouble),
    state === "ending" &&
      secretEndsOn !== null &&
      h.div.class("faint small").children(own.validUntil(format.day(secretEndsOn))),
  );

/** What the last test has shown, and how long it took. */
export const LastTest = <M>(
  h: Html.H<M>,
  words: Wording,
  { connections: own }: StaffTexts,
  test: AccountStanding["test"],
) =>
  h.section
    .class("card stack")
    .children(
      h.div
        .class("row-apart")
        .children(h.h2(own.lastTest), test !== null && h.span.class("faint small").children(Moment(h, words, test.at))),
      test === null
        ? h.p.class("faint").children(own.untested)
        : h.div
            .class("row-apart")
            .children(
              test.trouble === null ? Status(h, "good", own.passed) : Status(h, "bad", test.trouble),
              h.span.class("faint small").children(words.format.duration(Duration.millis(test.took))),
            ),
    );

/** A moment in two lines, for the narrow column of a list with many. */
export const At = <M>(h: Html.H<M>, { format }: Wording, at: DateTime.Utc) =>
  h.time
    .attr("datetime", DateTime.formatIso(at))
    .children(h.div(format.day(format.dayOf(at))), h.div.class("faint small").children(format.time(at)));

const lookOf = ({ failed, worked }: ConnectionDay) =>
  failed > 0 ? (worked > 0 ? "day-mixed" : "day-failed") : worked > 0 ? "day-good" : "day-unused";

/** How many of some days were good, bad and unused, as far as there were any. */
const summary = (
  { format }: Wording,
  { connections: { days: own } }: StaffTexts,
  days: ReadonlyArray<ConnectionDay>,
): string => {
  const bad = Array.countBy(days, ({ failed }) => failed > 0);
  const unused = Array.countBy(days, ({ failed, worked }) => failed + worked === 0);
  const said = [
    { count: days.length - bad - unused, say: own.good },
    { count: bad, say: own.failed },
    { count: unused, say: own.unused },
  ];
  return format.list(
    Array.map(
      Array.filter(said, ({ count }) => count > 0),
      ({ count, say }) => say(format.count(count)),
    ),
  );
};

const bars = <M>(h: Html.H<M>, days: ReadonlyArray<ConnectionDay>) =>
  Array.map(days, (day) => h.span.key(day.day).class(lookOf(day)));

/** The last days as small bars, for a list. Who hears the page is told how many were good. */
export const Days = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, days: ReadonlyArray<ConnectionDay>) => {
  const label = summary(words, texts, days);
  return h.span
    .class("days")
    .attrs({ role: "img", "aria-label": label, title: label })
    .children(...bars(h, days));
};

/** The same across a page, with the first and the last day below. */
export const LastDays = <M>(h: Html.H<M>, words: Wording, texts: StaffTexts, days: ReadonlyArray<ConnectionDay>) => {
  const { format } = words;
  const ends = [...Option.toArray(Array.head(days)), ...Option.toArray(Array.last(days))];
  return h.section.class("card stack").children(
    h.div
      .class("row-apart")
      .children(
        h.h2(texts.connections.lastDays(format.count(days.length))),
        h.span.class("faint small").children(summary(words, texts, days)),
      ),
    h.div
      .class("days days-wide")
      .attr("aria-hidden", "true")
      .children(...bars(h, days)),
    h.div
      .class("row-apart faint small")
      .children(...Array.map(ends, ({ day }) => h.span.key(day).children(Day(h, words, day)))),
  );
};
