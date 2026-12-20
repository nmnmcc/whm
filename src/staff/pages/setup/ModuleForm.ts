/** The form for an account of the operator at a registrar or a payment gateway, drawn from the schema of its module. */
import { Array, Predicate, Record, Redacted } from "effect";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Badge } from "#components/Show";
import { Table } from "#components/Table";
import type { Wording } from "#components/Words";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { blankSettings, type Inputs, ModuleFields, type ModuleSettings } from "../../ModuleFields.ts";

/** An account as it is shown. */
interface Account<Name extends string> {
  readonly name: Name;
  readonly enabled: boolean;
  /** Nothing if it was never set up. */
  readonly settings: ModuleSettings | null;
  readonly secrets: ReadonlyArray<string>;
}

interface Values<Name extends string> {
  readonly name: Name;
  readonly enabled: boolean;
  readonly settings: ModuleSettings;
}

/** What the form holds at first. Whoever fills it in for the first time wants to use it. */
export const valuesOf = <Name extends string>(
  { enabled, name, settings }: Account<Name>,
  inputs: Inputs,
): Values<Name> => ({
  name,
  enabled: settings === null || enabled,
  settings: settings ?? blankSettings(inputs),
});

/** Leaves out the secrets once they are stored. */
export const withoutSecrets = <Name extends string>(values: Values<Name>): Values<Name> => ({
  ...values,
  settings: Record.filter(values.settings, Predicate.not(Redacted.isRedacted)),
});

/** All that wsctl knows, whether or not they are in use. */
export const AccountTable = <M, Name extends string>(
  h: Html.H<M>,
  words: Wording,
  { setup }: StaffTexts,
  accounts: ReadonlyArray<Account<Name>>,
  { href, label }: { readonly label: (name: Name) => string; readonly href: (name: Name) => string },
) =>
  Table(h, words, {
    rows: accounts,
    key: ({ name }) => name,
    columns: [
      { name: setup.name, cell: ({ name }) => h.a.attr("href", href(name)).children(label(name)) },
      {
        name: setup.state,
        cell: ({ enabled, settings }) =>
          settings === null
            ? Badge(h, "quiet", setup.modules.unset)
            : enabled
              ? Badge(h, "good", setup.isOn)
              : Badge(h, "warn", setup.isOff),
      },
    ],
  });

export const AccountInputs = <M, Name extends string>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values<Name>>,
  {
    account,
    enabled,
    href,
    inputs,
  }: {
    readonly account: Account<Name>;
    readonly inputs: Inputs;
    /** What it means that it is switched on. */
    readonly enabled: Fields.Labelled;
    /** The list. */
    readonly href: string;
  },
) => {
  const fields = Fields.of(h, words, form);
  return fields.form(
    ModuleFields(h, texts, fields, fields.cell("settings"), {
      name: account.name,
      inputs,
      stored: Array.fromIterable(account.secrets),
    }),
    fields.checkbox(fields.cell("enabled"), enabled),
    fields.finish(words.messages.common.save, href),
  );
};
