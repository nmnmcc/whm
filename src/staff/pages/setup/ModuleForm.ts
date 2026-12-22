/**
 * The accounts of the operator at registrars, payment providers and tax
 * authorities: a card for each that says what state it is in, and in front of
 * them the form for one, drawn from the schema of its module.
 */
import { Card, CardContent, CardLink, CardSupportingText } from "@nmnmcc/material/Card";
import { Icon } from "@nmnmcc/material/Icon";
import { Array, Option, Predicate, Record, Redacted } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import { Front } from "#components/Front";
import { Badge } from "#components/Show";
import type { Wording } from "#components/Words";
import type { ModuleSettings } from "#domain/Modules";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { blankSettings, type Inputs, ModuleFields } from "../../ModuleFields.ts";
import { StaffRoute } from "../../routes.ts";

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

/** All that wsctl knows, whether or not they are in use, and the form for the one that the address names. */
export const Accounts = <M, A extends Account<string>, Form extends View.Content<M, any>>(
  h: Html.H<M>,
  { setup }: StaffTexts,
  accounts: ReadonlyArray<A>,
  {
    about,
    edit,
    form,
    href,
    icon,
    label,
  }: {
    readonly label: (account: A) => string;
    /** One line for whoever does not know it. */
    readonly about: (account: A) => string;
    readonly icon: string;
    readonly href: (name: A["name"]) => string;
    readonly edit: string | undefined;
    readonly form: (account: A) => Form;
  },
) => {
  const own = setup.modules;
  const open = Option.getOrUndefined(Array.findFirst(accounts, ({ name }) => name === edit));
  return h.div.class("stack").children(
    h.div.class("tiles tiles-l").children(
      ...Array.map(accounts, (account) =>
        Card(h, { variant: "filled" })
          .key(account.name)
          .children(
            CardLink(h, { label: label(account), href: href(account.name) }),
            CardContent(h).children(
              h.div
                .class("stack")
                .children(
                  h.div
                    .class("row-apart")
                    .children(
                      h.h2.class("with-icon").children(Icon(h, icon), h.span(label(account))),
                      account.settings === null
                        ? Badge(h, "quiet", own.unset)
                        : account.enabled
                          ? Badge(h, "good", own.inUse)
                          : Badge(h, "quiet", setup.isOff),
                    ),
                  CardSupportingText(h).children(about(account)),
                ),
            ),
          ),
      ),
    ),
    Front(h, {
      props: { title: open === undefined ? null : label(open), name: "edit" },
      slots: { form: h.div.key(open?.name ?? "none").children(open === undefined ? null : form(open)) },
    }),
  );
};

export const AccountInputs = <M, Name extends string, Before extends View.Children<M>[number] = null>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values<Name>>,
  {
    account,
    before,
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
    /** What has to be done elsewhere before a setting can be filled in. */
    readonly before?: { readonly setting: string; readonly view: Before } | undefined;
  },
) => {
  const fields = Fields.of(h, words, form);
  const own = texts.setup.modules;
  const isTried = Array.some(inputs, ({ input }) => input._tag === "Secret");
  const { settings } = form.whole.value;
  // What is stored was entered for the server that stood there, so another one needs its own.
  const isElsewhere = Array.some(
    inputs,
    ({ input, name }) => input._tag === "Address" && settings[name] !== account.settings?.[name],
  );
  return fields.form(
    ModuleFields(h, fields, fields.cell("settings"), {
      inputs,
      stored: isElsewhere ? [] : Array.fromIterable(account.secrets),
      before,
    }),
    fields.checkbox(fields.cell("enabled"), enabled),
    isTried && form.whole.value.enabled && h.p.class("notice").children(Icon(h, "cable"), h.span(own.tried)),
    isTried &&
      account.settings !== null &&
      h.p(h.a.attr("href", StaffRoute.ModuleCalls.href({ search: { module: account.name } })).children(own.calls)),
    fields.finish(words.messages.common.save, href),
  );
};
