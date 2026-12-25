/**
 * The statuses that the operator keeps for one kind of record, each with a meaning that wsctl acts on, such as those of
 * tickets and those of projects. wsctl gives some of them by itself: those keep their meaning or choose among a few, and
 * they stay.
 */
import { Array } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Editing, Removing } from "#components/Editing";
import type { Effect } from "#components/Effects";
import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Opening } from "#components/Opening";
import { Part } from "#components/Record";
import type { Wording } from "#components/Words";
import type { TranslatedNotes } from "#domain/Translated";
import { Hue } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import type { Kind } from "./StatusTable.ts";
import { Succession } from "./Succession.ts";

/** What the form of a status holds. */
export interface Looks<Meaning extends string> {
  readonly name: typeof TranslatedNotes.Encoded;
  readonly hue: Hue | null;
  readonly meaning: Meaning;
}

/* oxlint-disable typescript/no-unnecessary-type-parameters -- The page sees through them what its forms need. */
export const KeptStatuses = <
  M,
  Id extends string,
  Own extends Id,
  Meaning extends string,
  S extends { readonly id: Id; readonly meaning: Meaning },
  Listed extends View.Content<M, any>,
  Adding extends View.Content<M, any>,
  Changing extends View.Content<M, any>,
  Removing extends View.Content<M, any>,
>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly words: Wording },
  {
    back,
    edit,
    remove,
    statuses,
    table,
    title,
    uses,
  }: {
    readonly title: string;
    readonly back: string;
    readonly statuses: ReadonlyArray<S>;
    readonly table: Listed;
    readonly edit: Id | "new" | undefined;
    readonly remove: Own | undefined;
    /** What names the one that is removed. */
    readonly uses: ReadonlyArray<Effect>;
  },
  { editing, isOwn, meanings, nameOf }: Kind<Id, Own, Meaning, S>,
  forms: {
    readonly adding: (inputs: (form: Fields.Parts<Looks<Meaning>>) => Form.Drawn<M>) => Adding;
    readonly changing: (status: S, inputs: (form: Fields.Parts<Looks<Meaning>>) => Form.Drawn<M>) => Changing;
    readonly removing: (
      id: Own,
      successor: (form: Fields.Parts<{ readonly successor: string }>) => Form.Drawn<M>,
    ) => Removing;
  },
) => {
  /* oxlint-enable typescript/no-unnecessary-type-parameters */
  const { texts, words } = reads;
  const { customers, setup, support } = texts;
  const { statuses: own } = setup;

  const inputs = (possible: ReadonlyArray<Meaning>) => (form: Fields.Parts<Looks<Meaning>>) => {
    const fields = Fields.of(h, words, form);
    return fields.form(
      fields.translated(fields.cell("name"), { label: setup.name }),
      fields.optionalSelect(fields.cell("hue"), {
        label: own.hue,
        none: own.usualHue,
        options: Array.map(Hue.literals, (value) => ({ value, label: customers.groups.hues[value] })),
      }),
      possible.length > 1 &&
        fields.select(fields.cell("meaning"), {
          label: own.meaning,
          options: Array.map(possible, (value) => ({ value, label: meanings.names(words)[value] })),
        }),
      fields.finish(words.messages.common.save, back),
    );
  };

  return Part(
    h,
    { title, more: Opening(h, { props: { label: own.add, href: editing("new"), look: "text" } }) },
    table,
    Editing(h, edit, statuses, {
      adding: { title: own.add, form: () => forms.adding(inputs(meanings.all)) },
      changing: { title: own.edit, form: (status) => forms.changing(status, inputs(meanings.of(status.id))) },
    }),
    Removing(
      h,
      remove,
      Array.flatMap(statuses, (status) => (isOwn(status.id) ? [{ id: status.id, name: nameOf(words, status) }] : [])),
      {
        title: ({ name }) => support.succession.remove(name),
        form: ({ id }) =>
          forms.removing(id, (form) =>
            Succession(h, reads, form, {
              options: Array.map(
                Array.filter(statuses, (other) => other.id !== id),
                (other) => ({ value: other.id, label: nameOf(words, other) }),
              ),
              effects: uses,
              back,
            }),
          ),
      },
    ),
  );
};
