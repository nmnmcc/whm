/** What customers say about themselves: what they have to say when they sign up, and what they can change later. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import type * as Form from "#components/Form";
import { Rows } from "#components/Table";
import type { Wording } from "#components/Words";
import type { FieldView } from "#domain/CustomFields";
import type { SettingsForm } from "#domain/Settings";
import { type LockableField, ProfileField } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";

type Values = typeof SettingsForm.Encoded;

/** Something that the profile has by itself, or a field of the operator. */
type Row =
  | { readonly _tag: "Own"; readonly field: LockableField | "email" }
  | { readonly _tag: "Custom"; readonly field: FieldView };

const isProfile = (field: LockableField | "email"): field is ProfileField => field !== "name" && field !== "email";

/** Whether something is in a list, as a choice of its own. */
const among = <A extends string>(
  { path, set, value }: Form.Cell<ReadonlyArray<A>, Values>,
  member: A,
): Form.Cell<boolean, Values> => ({
  path: `${path}.${member}`,
  value: Array.contains(value, member),
  set: (isIn) => set(isIn ? [...value, member] : Array.filter(value, (one) => one !== member)),
});

export const SignUpTable = <M>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  fields: Fields.Fields<M, Values>,
  custom: ReadonlyArray<FieldView>,
) => {
  const { signUp: own } = setup;
  const { messages, translate } = words;
  const { entrance, vocabulary } = messages;
  const required = fields.cell("requiredFields");
  const locked = fields.cell("lockedFields");
  const nameOf = (field: LockableField | "email") =>
    field === "email" ? entrance.signIn.email : vocabulary.profileField[field];

  /**
   * What nobody can leave out is no choice. Address and telephone are only asked for if they are required, and the rest
   * of whoever says that the account is for a company.
   */
  const asked = (field: LockableField | "email") => {
    if (!isProfile(field)) return own.required;
    const { path, set, value } = among(required, field);
    return h.div.class("cell-field").children(
      fields.select(
        { path, value: value ? "required" : "optional", set: (next) => set(next === "required") },
        {
          label: nameOf(field),
          options: [
            { value: "required", label: own.required },
            { value: "optional", label: field === "address" || field === "phone" ? own.notAsked : own.optional },
          ],
        },
      ),
    );
  };
  const changed = (field: LockableField | "email") => {
    // Whoever signs in with an address can always say that it is another one.
    if (field === "email") return own.yes;
    const { path, set, value: isLocked } = among(locked, field);
    return fields.rowSwitch(
      { path, value: isLocked ? null : true, set: (open) => set(open === null) },
      { label: `${nameOf(field)}: ${own.changed}`, start: true },
    );
  };

  const rows = Array.appendAll<Row, Row>(
    Array.map(["name", "email", ...ProfileField.literals] as const, (field) => ({ _tag: "Own" as const, field })),
    Array.map(custom, (field) => ({ _tag: "Custom" as const, field })),
  );
  return Rows(h, words, {
    rows,
    isNarrow: true,
    key: (row) => (row._tag === "Own" ? row.field : row.field.id),
    columns: [
      {
        name: own.field,
        cell: (row) =>
          row._tag === "Own"
            ? nameOf(row.field)
            : h.a
                .attr("href", StaffRoute.CustomFields.href({ search: { of: "Customers", edit: row.field.id } }))
                .children(translate(row.field.name)),
      },
      {
        name: own.asked,
        isBeside: true,
        cell: (row) =>
          row._tag === "Own"
            ? asked(row.field)
            : row.field.asked
              ? row.field.required
                ? own.required
                : own.optional
              : own.notAsked,
      },
      {
        name: own.changed,
        cell: (row) => (row._tag === "Own" ? changed(row.field) : row.field.staffOnly ? own.no : own.yes),
      },
    ],
  });
};
