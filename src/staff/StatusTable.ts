/**
 * The statuses of one kind of record in the order of the operator, with how many records have each of them. Their order
 * and their meanings are changed there, and hold at once.
 */
import { Array, Schema } from "effect";
import type { Command } from "effect/ui";
import type { Html } from "effect/ui/html";

import { BareSelect } from "#components/Control";
import type { Failure } from "#components/Failure";
import type { Tag } from "#components/Show";
import type { Wording } from "#components/Words";

import * as ArrangedTable from "./ArrangedTable.ts";

type Asking<R> = Command.Unmatched<unknown, Failure, R, "Effect">;

/** What tells the statuses of one kind of record apart from those of another. */
export interface Kind<Id extends string, Own extends Id, Meaning extends string, S> {
  readonly nameOf: (words: Wording, status: S) => string;
  readonly badge: <M>(h: Html.H<M>, words: Wording, status: S) => ReturnType<typeof Tag<M>>;
  readonly meanings: {
    readonly all: ReadonlyArray<Meaning>;
    /** What a status can mean. Those that wsctl gives mean less. */
    readonly of: (id: Id) => ReadonlyArray<Meaning>;
    readonly names: (words: Wording) => Readonly<Record<Meaning, string>>;
    /** Whether something is due as long as a record is in a status that means this. */
    readonly isTimed: (meaning: Meaning) => boolean;
  };
  /** Whether the operator added a status, and can remove it. */
  readonly isOwn: (id: Id) => id is Own;
  readonly editing: (id: Id | "new") => string;
  readonly removing: (id: Own) => string;
}

export const make = <
  Id extends string,
  Own extends Id,
  Meaning extends string,
  S extends { readonly id: Id; readonly meaning: Meaning },
  SCode,
  Arranging,
  Changing,
>(
  name: string,
  status: Schema.Codec<S, SCode>,
  { badge, editing, isOwn, meanings, nameOf, removing }: Kind<Id, Own, Meaning, S>,
  asking: {
    readonly arrange: (ids: ReadonlyArray<Id>) => Asking<Arranging>;
    readonly edit: (status: S) => Asking<Changing>;
  },
) => {
  const { isTimed, names, of } = meanings;
  return ArrangedTable.make(
    name,
    /** A status, and how many records have it. */
    Schema.Struct({ id: Schema.String, status, count: Schema.Int }),
    {
      nameOf: (words, row) => nameOf(words, row.status),
      arrange: (rows) => asking.arrange(Array.map(rows, (row) => row.status.id)),
      edit: (row) => asking.edit(row.status),
      columns: (h, { texts, visit, words }, change) => {
        const { common } = words.messages;
        const { setup, support } = texts;
        const { statuses: own } = setup;
        return [
          {
            name: setup.name,
            cell: ({ status: one }) => h.a.attr("href", editing(one.id)).children(badge(h, words, one)),
          },
          {
            name: own.meaning,
            cell: ({ status: one, ...row }) => {
              const possible = of(one.id);
              return change.isOff || possible.length < 2
                ? names(words)[one.meaning]
                : h.div.class("cell-field").children(
                    BareSelect(h, {
                      id: h.id(`meaning-${one.id}`),
                      name: `meaning-${one.id}`,
                      label: common.about(nameOf(words, one), own.meaning),
                      isRequired: true,
                      options: Array.map(possible, (value) => ({ value, label: names(words)[value] })),
                      value: one.meaning,
                      onPick: (meaning) => change.to({ ...row, status: { ...one, meaning } }),
                    }),
                  );
            },
          },
          { name: own.set, cell: ({ status: one }) => (isOwn(one.id) ? own.byHand : own.byItself) },
          { name: own.isTimed, cell: ({ status: one }) => (isTimed(one.meaning) ? common.yes : common.no) },
          { name: own.count, isNumber: true, isBeside: true, cell: ({ count }) => words.format.number(count) },
          {
            name: null,
            cell: ({ status: { id }, status: one }) =>
              isOwn(id) && visit.may("settings.delete")
                ? h.a
                    .attrs({ href: removing(id), "aria-label": support.succession.remove(nameOf(words, one)) })
                    .children(common.remove)
                : null,
          },
        ];
      },
    },
  );
};
