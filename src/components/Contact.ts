/** What is asked about a contact of an account, and what is shown of one. It is the same for customers and for staff. */
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type { ContactForm } from "#domain/Accounts";
import { type PermissionChoice, permissionsOf, setOf, sets } from "#domain/ContactRights";
import type { CountryCode } from "#domain/Text";
import {
  ContactMailKind,
  type ContactPermission,
  PermissionArea,
  type PermissionSet,
  PermissionSet as Sets,
} from "#domain/Vocabulary";

import { OptionalAddressFields } from "./Address.ts";
import type { Fields } from "./Fields.ts";
import * as Form from "./Form.ts";
import { dialled } from "./Phone.ts";
import { blankAddress, languages } from "./Profile.ts";
import type { Wording } from "./Words.ts";

type Choice = typeof PermissionChoice.Encoded;

/** Nobody has said yet what somebody may do. */
export const undecided: Choice = { set: null, chosen: [] };

/** What somebody may do: a set that many want, or each thing for itself. */
export const PermissionFields = <M, Whole extends object>(
  h: Html.H<M>,
  { messages: { vocabulary } }: Wording,
  fields: Fields<M, Whole>,
  { path, set, value }: Form.Cell<Choice, Whole>,
  { inDetail, permissions }: { readonly permissions: string; readonly inDetail: string },
) => {
  const chosen = Form.at({ path, set, value }, "chosen");
  return h.div.class("stack").children(
    fields.radios<PermissionSet | null>(
      {
        path: `${path}.set`,
        value: value.set,
        // Whoever then chooses one by one goes on from the set.
        set: (next) => set({ set: next, chosen: next === null || next === "chosen" ? value.chosen : sets[next] }),
      },
      {
        label: permissions,
        isColumn: true,
        options: Array.map(Sets.literals, (each) => ({ value: each, label: vocabulary.permissionSet[each] })),
      },
    ),
    value.set === "chosen" &&
      fields.group(
        chosen.path,
        { label: inDetail },
        ...Array.map(PermissionArea.literals, (area) =>
          fields.checks(
            { ...chosen, path: `${chosen.path}.${area}` },
            {
              label: vocabulary.permissionArea[area],
              options: Array.map(permissionsOf(area), (each) => ({
                value: each,
                label: vocabulary.contactPermission[each],
              })),
            },
          ),
        ),
      ),
  );
};

/** All that is on record about a contact. */
export const ContactFields = <M>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, typeof ContactForm.Encoded>,
  {
    back,
    labels,
    region,
    texts,
  }: {
    readonly back: string;
    /** Where the reader is, for an address that is not there yet. */
    readonly region: CountryCode | null;
    readonly labels: Readonly<Record<"company" | "hasAddress" | "language" | "name" | "phone" | "taxId", string>>;
    readonly texts: Readonly<Record<"canSignIn" | "canSignInHint" | "copies" | "inDetail" | "permissions", string>>;
  },
) => {
  const { common, entrance, vocabulary } = words.messages;
  const address = fields.cell("address");
  const permissions = fields.cell("permissions");
  return fields.form(
    fields.optionalText(fields.cell("name"), {
      label: labels.name,
      isDemanded: permissions.value === null || address.value !== null,
    }),
    fields.text(fields.cell("email"), { label: entrance.signIn.email, type: "email" }),
    fields.switched(permissions, { label: texts.canSignIn, hint: texts.canSignInHint, start: undecided }, (cell) =>
      PermissionFields(h, words, fields, cell, texts),
    ),
    fields.checks(fields.cell("copies"), {
      label: texts.copies,
      options: Array.map(ContactMailKind.literals, (value) => ({ value, label: vocabulary.mailKind[value] })),
    }),
    fields.select(fields.cell("language"), { label: labels.language, options: languages }),
    fields.text(fields.cell("company"), { label: labels.company }),
    fields.optionalText(fields.cell("phone"), {
      label: labels.phone,
      ...dialled(words, fields.cell("phone").value, address.value),
    }),
    OptionalAddressFields(h, words, fields, address, { blank: blankAddress(region), label: labels.hasAddress }),
    fields.text(fields.cell("taxId"), { label: labels.taxId }),
    fields.finish(common.save, back),
  );
};

/** In one line what a contact may do. */
export const permissionsIn = (
  { format, messages: { vocabulary } }: Wording,
  permissions: ReadonlyArray<ContactPermission>,
): string => {
  const set = setOf(permissions);
  return set === "chosen"
    ? format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]))
    : vocabulary.permissionSet[set];
};
