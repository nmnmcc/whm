/**
 * The statuses that the operator keeps, each with a meaning that wsctl acts
 * on, such as those of tickets and those of projects. wsctl gives some of them
 * by itself: those keep their meaning or choose among a few, and they stay.
 */
import { Array } from "effect";
import type { AsyncResult } from "effect/reactivity";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import { Editing, Heading } from "#components/Editing";
import type { Failure } from "#components/Failure";
import * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Loaded } from "#components/Loaded";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { TranslatedNotes } from "#domain/Translated";
import { Hue } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { Succession } from "./Succession.ts";

/** What the form of a status holds. */
export interface Looks<Meaning extends string> {
  readonly name: typeof TranslatedNotes.Encoded;
  readonly hue: Hue | null;
  readonly meaning: Meaning;
  readonly position: number;
}

/** What a form shows of a status, and what it may mean. */
interface Shown<Meaning extends string> {
  readonly nameHint: string;
  readonly meanings: ReadonlyArray<Meaning>;
}

/** What tells the statuses of one kind of record apart from those of another. */
export interface Kind<M, Id extends string, Own extends Id, Meaning extends string, S> {
  /** What the page says about them in its own words. */
  readonly about: {
    readonly intro: string;
    readonly nameHint: string;
    readonly usualNameHint: string;
    readonly meaningHint: string;
    readonly successorHint: string;
  };
  readonly nameOf: (status: S) => string;
  readonly badge: (status: S) => View.Content<M>;
  readonly meanings: {
    readonly all: ReadonlyArray<Meaning>;
    /** What a status can mean. Those that wsctl gives mean less. */
    readonly of: (id: Id) => ReadonlyArray<Meaning>;
    readonly names: Readonly<Record<Meaning, string>>;
  };
  /** Whether the operator added a status, and can remove it. */
  readonly isOwn: (id: Id) => id is Own;
  readonly href: (search: { readonly edit?: Id | "new"; readonly remove?: Own }) => string;
}

/* oxlint-disable typescript/no-unnecessary-type-parameters -- The page sees through them what its forms need. */
export const KeptStatuses = <
  M,
  Id extends string,
  Own extends Id,
  Meaning extends string,
  S extends { readonly id: Id; readonly meaning: Meaning },
  Adding extends View.Content<M, any>,
  Changing extends View.Content<M, any>,
  Removing extends View.Content<M, any>,
>(
  h: Html.H<M>,
  reads: { readonly texts: StaffTexts; readonly words: Wording },
  {
    edit,
    remove,
    statuses,
    title,
  }: {
    readonly title: View.Content<M>;
    readonly statuses: AsyncResult.AsyncResult<ReadonlyArray<S>, Failure>;
    readonly edit: Id | "new" | undefined;
    readonly remove: Own | undefined;
  },
  kind: Kind<M, Id, Own, Meaning, S>,
  forms: {
    readonly adding: (inputs: (form: Fields.Parts<Looks<Meaning>>) => Form.Drawn<M>) => Adding;
    readonly changing: (status: S, inputs: (form: Fields.Parts<Looks<Meaning>>) => Form.Drawn<M>) => Changing;
    readonly removing: (
      id: Own,
      successor: (form: Fields.Parts<{ readonly successor: string | null }>) => Form.Drawn<M>,
    ) => Removing;
  },
) => {
  /* oxlint-enable typescript/no-unnecessary-type-parameters */
  const { texts, words } = reads;
  const { common } = words.messages;
  const { customers, setup, support } = texts;
  const { statuses: own } = setup;
  const { about, href, isOwn, meanings, nameOf } = kind;
  const back = href({});

  const inputs =
    ({ meanings: possible, nameHint }: Shown<Meaning>) =>
    (form: Fields.Parts<Looks<Meaning>>) => {
      const fields = Fields.of(h, words, form);
      return fields.form(
        fields.translated(fields.cell("name"), { label: setup.name, hint: nameHint }),
        fields.optionalSelect(fields.cell("hue"), {
          label: own.hue,
          none: own.usualHue,
          options: Array.map(Hue.literals, (value) => ({ value, label: customers.groups.hues[value] })),
        }),
        possible.length > 1 &&
          fields.select(fields.cell("meaning"), {
            label: own.meaning,
            hint: about.meaningHint,
            options: Array.map(possible, (value) => ({ value, label: meanings.names[value] })),
          }),
        fields.integer(fields.cell("position"), {
          label: support.departments.position,
          hint: support.departments.positionHint,
        }),
        fields.finish(common.save, back),
      );
    };

  return h.section.class("stack").children(
    Heading(h, title, { label: own.add, href: href({ edit: "new" }) }),
    h.p(about.intro),
    Loaded(h, words, statuses, (all) =>
      h.div.class("stack").children(
        Editing(h, edit, all, {
          adding: {
            title: own.add,
            form: () => forms.adding(inputs({ nameHint: about.nameHint, meanings: meanings.all })),
          },
          changing: {
            title: own.edit,
            form: (status) =>
              forms.changing(
                status,
                inputs({
                  nameHint: isOwn(status.id) ? about.nameHint : about.usualNameHint,
                  meanings: meanings.of(status.id),
                }),
              ),
          },
        }),
        ...Array.map(
          Array.filter(all, (status) => status.id === remove),
          (status) =>
            h.section
              .key(status.id)
              .class("card stack")
              .children(
                h.h2(support.succession.remove(nameOf(status))),
                isOwn(status.id) &&
                  forms.removing(status.id, (form) =>
                    Succession(h, reads, form, {
                      options: Array.map(
                        Array.filter(all, (other) => other.id !== status.id),
                        (other) => ({ value: other.id, label: nameOf(other) }),
                      ),
                      hint: about.successorHint,
                      back,
                    }),
                  ),
              ),
        ),
        Table(h, words, {
          rows: all,
          key: ({ id }) => id,
          empty: { add: null },
          columns: [
            {
              name: setup.name,
              cell: (status) => h.a.attr("href", href({ edit: status.id })).children(kind.badge(status)),
            },
            { name: own.meaning, needsName: true, cell: ({ meaning }) => meanings.names[meaning] },
            {
              name: null,
              cell: (status) =>
                isOwn(status.id) &&
                h.a
                  .attrs({
                    href: href({ remove: status.id }),
                    "aria-label": support.succession.remove(nameOf(status)),
                  })
                  .children(common.remove),
            },
          ],
        }),
      ),
    ),
  );
};
