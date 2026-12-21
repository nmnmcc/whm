/**
 * Work on several things of a list at once: the boxes by which they are
 * chosen, and what was not done. Whoever may not do the work sees the list
 * without them.
 */
import { Button } from "@nmnmcc/material/Button";
import { Checkbox } from "@nmnmcc/material/Checkbox";
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import { explain } from "#components/Failure";
import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Wrong } from "#components/Submission";
import type { Wording } from "#components/Words";
import { Refused, type Rule } from "#domain/Errors";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

/** The box by which one of a list is chosen. */
const Choice = <M, Whole extends object>(
  h: Html.H<M>,
  form: Fields.Parts<Whole>,
  { path, set, value }: Form.Cell<ReadonlyArray<string>, Whole>,
  { id, label }: { readonly id: string; readonly label: string },
) =>
  form.control(h, `${path}.${id}`, (within, tell) =>
    Checkbox(within, {
      checked: Array.contains(value, id),
      ariaLabel: label,
      name: `${path}.${id}`,
      onToggle: (isChosen) => tell(set(isChosen ? [...value, id] : Array.filter(value, (other) => other !== id))),
    }),
  );

/** The column of a table with the boxes by which its rows are chosen, as far as whoever looks may work with them. */
export const choices = <M, Whole extends object, A extends { readonly id: string }>(
  h: Html.H<M>,
  form: Fields.Parts<Whole>,
  cell: Form.Cell<ReadonlyArray<string>, Whole>,
  label: (row: A) => string,
) => (form.maySend ? [{ name: null, cell: (row: A) => Choice(h, form, cell, { id: row.id, label: label(row) }) }] : []);

/** The button that chooses all that are shown, or none of them once all are chosen. */
export const ChooseAll = <M, Whole extends object>(
  h: Html.H<M>,
  { sales: { several } }: StaffTexts,
  form: Fields.Parts<Whole>,
  { set, value }: Form.Cell<ReadonlyArray<string>, Whole>,
  shown: ReadonlyArray<string>,
) => {
  const isEach = Array.every(shown, (id) => Array.contains(value, id));
  return (
    form.maySend &&
    h.div(
      form.changes(Button(h, { label: isEach ? several.none : several.all, color: "text" }), set(isEach ? [] : shown)),
    )
  );
};

/** Says that nothing is chosen, if someone tries to do something with that. */
export const NothingChosen = <M, Whole extends object>(
  h: Html.H<M>,
  { sales: { several } }: StaffTexts,
  { problem }: Fields.Parts<Whole>,
  { path }: Form.Cell<ReadonlyArray<string>, Whole>,
) => problem(path) !== undefined && Wrong(h, several.nothing);

/** What was refused, each with its name and the reason. */
export const Refusals = <M>(
  h: Html.H<M>,
  words: Wording,
  { sales: { several } }: StaffTexts,
  refused: ReadonlyArray<{ readonly id: string; readonly rule: Rule; readonly detail?: string }>,
  shown: ReadonlyArray<{ readonly id: string; readonly name: string }>,
) =>
  Array.isReadonlyArrayNonEmpty(refused) &&
  h.div
    .class("stack")
    .attr("role", "status")
    .children(
      h.p(several.refused),
      h.ul.children(
        ...Array.flatMap(shown, ({ id, name }) =>
          Array.map(
            Array.filter(refused, (refusal) => refusal.id === id),
            (refusal) => h.li.key(id).children(h.strong(name), " – ", explain(new Refused(refusal), words)),
          ),
        ),
      ),
    );
