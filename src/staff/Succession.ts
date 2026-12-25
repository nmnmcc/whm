/**
 * What is removed may be named by tickets, projects, rules and plans. Staff say what those name instead, and see how
 * many there are.
 */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { type Effect, Effects } from "#components/Effects";
import * as Fields from "#components/Fields";
import type { IconName } from "#components/Icon";
import type { Wording } from "#components/Words";
import type { DepartmentUses, Uses } from "#domain/Uses";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

interface Reads {
  readonly texts: StaffTexts;
  readonly words: Wording;
}

/** What names a department or a status, each kind with its number. */
export const effectsOf = (
  { texts, words: { format } }: Reads,
  { hooks, open, plans, rules, tickets, views }: Uses,
): ReadonlyArray<Effect> => {
  const { support, titles } = texts;
  const { succession: own } = support;
  const counted = (icon: IconName, name: string, count: number): ReadonlyArray<Effect> =>
    count === 0 ? [] : [{ icon, name, end: format.number(count) }];
  return [
    ...counted("ticket", open === 0 ? titles.Tickets : own.tickets(format.count(open)), tickets),
    ...counted("play", titles.TicketRules, rules),
    ...counted("schedule", support.plans.title, plans),
    ...counted("send", titles.Notifications, hooks),
    ...counted("filter", own.views, views),
  ];
};

export const departmentEffects = (
  reads: Reads,
  { addresses, fields, settings, staff, ...uses }: DepartmentUses,
): ReadonlyArray<Effect> => {
  const { format } = reads.words;
  const { support, titles } = reads.texts;
  return [
    ...effectsOf(reads, uses),
    ...(fields === 0 ? [] : [{ icon: "edit", name: titles.CustomFields, end: format.number(fields) } as const]),
    ...(settings === 0 ? [] : [{ icon: "settings", name: titles.Setup, end: format.number(settings) } as const]),
    ...(staff === 0 ? [] : [{ icon: "team", name: support.departments.staff, end: format.number(staff) } as const]),
    ...Array.map(addresses, (name) => ({ icon: "mail", name }) as const),
  ];
};

export const Succession = <M>(
  h: Html.H<M>,
  { texts, words }: Reads,
  form: Fields.Parts<{ readonly successor: string }>,
  {
    back,
    effects,
    options,
  }: {
    readonly options: ReadonlyArray<{ readonly value: string; readonly label: string }>;
    /** What names it, which is little to nothing for one that nobody has used. */
    readonly effects: ReadonlyArray<Effect>;
    readonly back: string;
  },
) => {
  const fields = Fields.of(h, words, form);
  return fields.form(
    fields.select(fields.cell("successor"), { label: texts.support.succession.successor, options }),
    Array.isReadonlyArrayNonEmpty(effects) && Effects(h, words, effects),
    fields.finish(words.messages.common.remove, back, "bad"),
  );
};
