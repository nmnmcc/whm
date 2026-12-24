/** How a connection is shown wherever there is one: its name, its place, its state and its last days. */
import { Array, DateTime } from "effect";
import type { Html } from "effect/ui/html";

import { type Mood, Status } from "#components/Show";
import type { Wording } from "#components/Words";
import { type ConnectionDay, type ConnectionState, ConnectionView } from "#domain/Connections";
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
  });

/** Who is behind it. */
export const serviceOf = ({ messages, translate }: Wording, texts: StaffTexts, what: What): string =>
  What.match(what, {
    Module: ({ label }) => translate(label),
    Mail: ({ service }) => serviceLabel(texts, service),
    Hook: ({ channel }) => texts.hooks.channels[channel],
    SignIn: ({ kind }) => messages.vocabulary.providerKind[kind],
  });

/** Where it is set up. */
export const placeOf = (what: What): string =>
  What.match(what, {
    Module: ({ kind, name }) => modulePlace[kind](name).href,
    Mail: ({ id }) => StaffRoute.MailAccount.href({ params: { id } }),
    Hook: ({ id }) => StaffRoute.Hook.href({ params: { id } }),
    SignIn: ({ id }) => StaffRoute.IdentityProviders.href({ search: { edit: id } }),
  });

const moods = { good: "good", failing: "bad", waits: "warn", off: "quiet" } as const satisfies Readonly<
  Record<ConnectionState, Mood>
>;

/** Its state, and what the other system says if it does not work. */
export const State = <M>(
  h: Html.H<M>,
  { connections: own }: StaffTexts,
  { state, trouble }: Pick<ConnectionView, "state" | "trouble">,
) =>
  h.div.children(
    Status(h, moods[state], own.states[state]),
    state === "failing" && trouble !== null && h.div.class("faint small").children(trouble),
  );

/** A moment in two lines, for the narrow column of a list with many. */
export const At = <M>(h: Html.H<M>, { format }: Wording, at: DateTime.Utc) =>
  h.time
    .attr("datetime", DateTime.formatIso(at))
    .children(h.div(format.day(format.dayOf(at))), h.div.class("faint small").children(format.time(at)));

const lookOf = ({ failed, worked }: ConnectionDay) =>
  failed > 0 ? (worked > 0 ? "day-mixed" : "day-failed") : worked > 0 ? "day-good" : "day-unused";

/** The last days as small bars. Who hears the page is told how many were good. */
export const Days = <M>(
  h: Html.H<M>,
  { format }: Wording,
  { connections: { days: own } }: StaffTexts,
  days: ReadonlyArray<ConnectionDay>,
) => {
  const bad = Array.countBy(days, ({ failed }) => failed > 0);
  const unused = Array.countBy(days, ({ failed, worked }) => failed + worked === 0);
  const said = [
    { count: days.length - bad - unused, say: own.good },
    { count: bad, say: own.failed },
    { count: unused, say: own.unused },
  ];
  const label = format.list(
    Array.map(
      Array.filter(said, ({ count }) => count > 0),
      ({ count, say }) => say(format.count(count)),
    ),
  );
  return h.span
    .class("days")
    .attrs({ role: "img", "aria-label": label, title: label })
    .children(...Array.map(days, (day) => h.span.key(day.day).class(lookOf(day))));
};
