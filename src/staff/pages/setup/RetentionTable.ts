/** For how long each kind of record is kept, with how many there are and how many of them the next daily work deletes. */
import { Array, Number, Struct } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import { Figures } from "#components/Record";
import { Moment } from "#components/Show";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import type { Kept, Retention } from "#domain/Retention";
import type { SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Values = typeof SettingsForm.Encoded;

/** What no rule deletes stands below the others. */
type Row = Kept | { readonly rule: "booked"; readonly count: number };

export const RetentionFigures = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  { deleted, kept, nextAt }: Retention,
) => {
  const own = setup.retention;
  const { format } = words;
  return Figures(h, [
    [own.due, Moment(h, words, nextAt)],
    [own.records, format.number(Number.sumAll(Array.map(kept, Struct.get("due"))))],
    [own.deleted, deleted === null ? null : format.number(deleted)],
  ]);
};

export const RetentionTable = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  fields: Fields.Fields<M, Values>,
  { booked, kept }: Retention,
) => {
  const { retention: own, settings } = setup;
  const { format } = words;
  const { cell } = fields;
  const rows = Array.append<Row, Row>(kept, { rule: "booked", count: booked });
  const control = ({ rule }: Row) => {
    if (rule === "booked") return own.forever;
    const label = own.of[rule];
    if (rule === "keepIncomingMails" || rule === "keepModuleLogs") {
      return fields.integer(cell(rule), { label, unit: settings.units.days(format.count(cell(rule).value)) });
    }
    const unit = settings.units[rule === "eraseAccountsAfter" ? "months" : "days"](format.count(cell(rule).value ?? 2));
    return fields.optionalInteger(cell(rule), { label, none: own.forever, unit });
  };
  return Rows(h, words, {
    rows,
    key: ({ rule }) => rule,
    columns: [
      { name: own.records, cell: ({ rule }) => own.of[rule] },
      { name: own.keep, cell: (row) => h.div.class("cell-field").children(control(row)) },
      { name: own.from, cell: ({ rule }) => (rule === "booked" ? "–" : own.since[rule]) },
      { name: own.count, isNumber: true, isBeside: true, cell: ({ count }) => format.number(count) },
      {
        name: own.due,
        isNumber: true,
        cell: (row) =>
          row.rule === "booked"
            ? "–"
            : h.div.children(
                format.number(row.due),
                row.drafted !== null && h.div.class("small").children(own.drafted(format.number(row.drafted))),
              ),
      },
    ],
  });
};
