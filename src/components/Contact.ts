/** What is asked about a contact of an account, and what is shown of one. It is the same for customers and for staff. */
import { Array, pipe } from "effect";
import type { Html } from "effect/ui/html";

import { includesAll } from "#domain/Access";
import type { ContactDetails } from "#domain/Accounts";
import {
  completed,
  isOfWebsites,
  permissionsOf,
  type Rights as RightsGiven,
  type RightsForm,
  setOf,
  sets,
  without,
} from "#domain/ContactRights";
import type { CountryCode } from "#domain/Text";
import {
  type AccountMailKind,
  type ContactPermission,
  PermissionArea,
  type PermissionSet,
  PermissionSet as Sets,
} from "#domain/Vocabulary";

import { AddressFields, blankAddress, OptionalAddressFields } from "./Address.ts";
import type { Fields } from "./Fields.ts";
import * as Form from "./Form.ts";
import { dialled } from "./Phone.ts";
import { languages } from "./Profile.ts";
import { Status } from "./Show.ts";
import type { Wording } from "./Words.ts";

type Rights = typeof RightsForm.Encoded;
type Choice = Rights["permissions"];
type Permissions = ReadonlyArray<ContactPermission>;

/** Nobody has said yet what somebody may do. */
export const undecided: Rights = {
  permissions: { set: null, chosen: [] },
  website: null,
  until: null,
  needsSecondStep: false,
};

/** The permissions that a choice stands for. */
const givenBy = ({ chosen, set }: Choice): Permissions => (set === null || set === "chosen" ? chosen : sets[set]);

/** The roles of which whoever gives them holds all, and the way to choose one by one. */
const rolesOf = ({ messages: { vocabulary } }: Wording, held: Permissions) =>
  pipe(
    Sets.literals,
    Array.filter((set) => set === "chosen" || includesAll(held, sets[set])),
    Array.map((value) => ({ value, label: vocabulary.permissionSet[value] })),
  );

const roleOf = <Whole>({ path, set, value }: Form.Cell<Choice, Whole>): Form.Cell<PermissionSet | null, Whole> => ({
  path: `${path}.set`,
  value: value.set,
  // Whoever then chooses one by one goes on from the role.
  set: (role) => set({ set: role, chosen: role === null || role === "chosen" ? givenBy(value) : sets[role] }),
});

/** The role in one field, where the permissions that it has stand beside it. */
export const RoleSelect = <M, Whole extends object>(
  words: Wording,
  fields: Fields<M, Whole>,
  cell: Form.Cell<Choice, Whole>,
  held: Permissions,
) => {
  const role = roleOf(cell);
  return fields.select<PermissionSet>(
    { ...role, value: role.value ?? "chosen" },
    { label: words.messages.rights.role, options: rolesOf(words, held) },
  );
};

/** Each permission for itself, in a row for each area. Whoever does not hold one cannot give it. */
export const PermissionRows = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  whole: Form.Cell<Rights, Whole>,
  held: Permissions,
) => {
  const { common, rights: own, vocabulary } = words.messages;
  const { path, set, value } = Form.at(whole, "permissions");
  const given = givenBy(value);
  const choose = (permissions: Permissions) => set({ set: setOf(permissions), chosen: permissions });
  // What a website is let with says nothing about the rest of the account.
  const offered = Array.filter(held, (each) => whole.value.website === null || isOfWebsites(each));
  const isAll = Array.isReadonlyArrayEmpty(Array.difference(offered, given));
  const cell: Form.Cell<Permissions, Whole> = {
    path: `${path}.chosen`,
    value: given,
    set: (next) => choose(Array.reduce(Array.difference(given, next), completed(next), without)),
  };
  return fields.composed(
    cell,
    { label: own.permissions },
    h.div
      .class("allowed-all")
      .children(fields.changes(isAll ? common.several.none : common.several.all, choose(isAll ? [] : offered))),
    h.div.class("allowed").children(
      ...Array.map(PermissionArea.literals, (area) =>
        h.div
          .key(area)
          .class("allowed-area")
          .attrs({ role: "group", "aria-label": vocabulary.permissionArea[area] })
          .children(
            h.span.class("field-label").children(vocabulary.permissionArea[area]),
            ...Array.map(permissionsOf(area), (each) =>
              fields.member(cell, each, {
                label: vocabulary.permissionInArea[each],
                isOff: !Array.contains([...offered, ...given], each),
              }),
            ),
          ),
      ),
    ),
  );
};

/** How far somebody gets, until when, and with what. */
export const LimitFields = <M, Whole extends object>(
  h: Html.H<M>,
  { messages: { rights: own } }: Wording,
  fields: Fields<M, Whole>,
  whole: Form.Cell<Rights, Whole>,
  /** The websites to choose from. Without a list the name of one is written. */
  websites: ReadonlyArray<string> | null,
) => {
  const website = Form.at(whole, "website");
  return [
    h.div.class("form-pairs").children(
      h.div.class("stack").children(
        websites === null
          ? fields.optionalText(website, { label: own.scope, none: own.whole })
          : fields.optionalSelect(website, {
              label: own.scope,
              none: own.whole,
              // One that the account does not have any more is still the one that somebody gets to.
              options: Array.map(Array.dedupe([...Array.fromNullishOr(website.value), ...websites]), (value) => ({
                value,
                label: value,
              })),
            }),
        fields.optionalDay(Form.at(whole, "until"), { label: own.until }),
      ),
    ),
    fields.checkbox(Form.at(whole, "needsSecondStep"), { label: own.needsSecondStep, isSwitch: true }),
  ] as const;
};

/** What somebody may do: a role that many want, or each thing for itself, and what limits them. */
export const RightsFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  whole: Form.Cell<Rights, Whole>,
  { held, websites }: { readonly held: Permissions; readonly websites: ReadonlyArray<string> | null },
) => {
  const role = roleOf(Form.at(whole, "permissions"));
  return h.div.class("stack").children(
    fields.radios<PermissionSet | null>(role, {
      label: words.messages.rights.role,
      options: rolesOf(words, held),
    }),
    role.value === "chosen" && PermissionRows(h, words, fields, whole, held),
    ...LimitFields(h, words, fields, whole, websites),
  );
};

/** What somebody may do and what not, by the parts of the account. */
export const PermissionList = <M>(h: Html.H<M>, words: Pick<Wording, "messages">, permissions: Permissions) => {
  const { rights: own, vocabulary } = words.messages;
  return h.ul.children(
    ...Array.map(PermissionArea.literals, (area) => {
      const all = permissionsOf(area);
      const given = Array.intersection(all, permissions);
      const name = vocabulary.permissionArea[area];
      const names = Array.map(given, (each) => vocabulary.permissionInArea[each]);
      return h.li
        .key(area)
        .children(
          given.length === 0
            ? Status(h, "quiet", name)
            : Status(h, "good", given.length === all.length ? name : own.inArea(name, Array.join(names, " · "))),
        );
    }),
  );
};

/** The kinds of mail that are chosen for a contact. Who hears of the network is chosen where its state is. */
export const copiedKinds: ReadonlyArray<AccountMailKind> = [
  "invoice",
  "product",
  "domain",
  "support",
  "affiliate",
  "general",
];

/** What is on record besides the name, which not everybody has to know. */
type Described = Omit<typeof ContactDetails.Encoded, "isPayer" | "name">;

/** All that is on record about a contact besides their name and what they may do: which mails go where, and who they are. */
export const DetailFields = <M, Whole extends object>(
  h: Html.H<M>,
  words: Wording,
  fields: Fields<M, Whole>,
  whole: Form.Cell<Described, Whole>,
  {
    labels,
    payer,
    region,
  }: {
    /** Where the reader is, for an address that is not there yet. */
    readonly region: CountryCode | null;
    /** Whether invoices are written to the contact, if that is said here. For that they need an address. */
    readonly payer: { readonly cell: Form.Cell<boolean, Whole>; readonly label: string } | null;
    readonly labels: Readonly<Record<"company" | "copies" | "hasAddress" | "language" | "phone" | "taxId", string>>;
  },
) => {
  const { entrance, vocabulary } = words.messages;
  const address = Form.at(whole, "address");
  const copies = Form.at(whole, "copies");
  const phone = Form.at(whole, "phone");
  const blank = blankAddress(region);
  return [
    h.div
      .class("form-pairs")
      .children(
        h.div
          .class("stack")
          .children(
            fields.text(Form.at(whole, "email"), { label: entrance.signIn.email, type: "email" }),
            fields.select(Form.at(whole, "language"), { label: labels.language, options: languages }),
          ),
      ),
    fields.group(
      copies.path,
      { label: labels.copies },
      h.div
        .class("boxes")
        .children(
          ...Array.map(copiedKinds, (kind) => fields.member(copies, kind, { label: vocabulary.mailKind[kind] })),
        ),
    ),
    payer !== null && fields.checkbox(payer.cell, { label: payer.label, isSwitch: true }),
    payer?.cell.value === true && address.value !== null
      ? AddressFields(h, words, fields, { ...address, value: address.value })
      : OptionalAddressFields(h, words, fields, address, { blank, label: labels.hasAddress }),
    h.div
      .class("form-pairs")
      .children(
        h.div
          .class("stack")
          .children(
            fields.text(Form.at(whole, "company"), { label: labels.company }),
            fields.optionalText(phone, { label: labels.phone, ...dialled(words, phone.value, address.value) }),
          ),
      ),
    fields.text(Form.at(whole, "taxId"), { label: labels.taxId }),
  ] as const;
};

/** In one line what a contact may do. */
export const permissionsIn = ({ format, messages: { vocabulary } }: Wording, permissions: Permissions): string =>
  format.list(Array.map(permissions, (each) => vocabulary.contactPermission[each]));

/** In one line what limits somebody. */
export const limitsIn = (
  { format, messages: { rights: own } }: Wording,
  { needsSecondStep, until, website }: RightsGiven,
): string =>
  Array.join(
    [
      website ?? own.whole,
      ...(until === null ? [] : [own.untilDay(format.day(until))]),
      ...(needsSecondStep ? [own.needsSecondStep] : []),
    ],
    " · ",
  );
