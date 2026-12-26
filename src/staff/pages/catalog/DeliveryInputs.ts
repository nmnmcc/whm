/** How a product is ordered, set up and ended. */
import { Array, Record } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

import * as Fields from "#components/Fields";
import type { Wording } from "#components/Words";
import type { CatalogChoices } from "#domain/Catalog";
import { blankSettings, type PanelPlan, type PanelView } from "#domain/Modules";
import type { PackageServer } from "#domain/Packages";
import { ProductKind, Setup } from "#domain/Vocabulary";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { brought, ModuleFields } from "../../ModuleFields.ts";
import type { Marks, Values } from "./Drafts.ts";
import { choosingPackage, groupsOf, serversOf } from "./ServerPackages.ts";

/** What a product says to a panel before anyone has filled in anything. */
export const blankPlan = ({ fields, name }: PanelView): PanelPlan => ({ name, settings: blankSettings(fields) });

const named = <A extends string>(names: Readonly<Record<A, string>>, values: ReadonlyArray<A>) =>
  Array.map(values, (value) => ({ value, label: names[value] }));

/** What is set up without an account of its own. */
const withoutPanel = {
  Staff: { _tag: "Staff" },
  Feature: { _tag: "Feature", feature: { key: "", value: "" } },
} as const satisfies Partial<Record<Values["delivery"]["_tag"], Values["delivery"]>>;

/** What can be said about the account of its own that a service gets, if it gets one. */
export const AccountInputs = <M>(
  h: Html.H<M>,
  words: Wording,
  { catalog: { products: own } }: StaffTexts,
  form: Fields.Parts<Values>,
  { panels, servers }: Pick<CatalogChoices, "panels"> & { readonly servers: ReadonlyArray<PackageServer> },
) => {
  const fields = Fields.of(h, words, form);
  const { whole } = form;
  const { delivery } = whole.value;
  if (delivery._tag !== "Account") return [];
  const { plan, serverGroup } = delivery;
  const set = (next: Partial<typeof delivery>): Values => ({ ...whole.value, delivery: { ...delivery, ...next } });
  const known = groupsOf(servers, plan.name);
  // One that has no server any more stays what it is until someone chooses another.
  const groups = serverGroup === "" || Array.contains(known, serverGroup) ? known : [serverGroup, ...known];
  return [
    Array.isReadonlyArrayNonEmpty(groups) &&
      fields.optionalSelect(
        {
          path: "delivery.serverGroup",
          value: serverGroup === "" ? null : serverGroup,
          set: (group) => set({ serverGroup: group ?? "" }),
        },
        {
          label: own.serverGroup,
          none: own.anyServer,
          options: Array.map(groups, (group) => ({ value: group, label: group })),
        },
      ),
    ModuleFields(
      h,
      fields,
      {
        path: "delivery.plan.settings",
        value: plan.settings,
        set: (settings) => set({ plan: { ...plan, settings } }),
      },
      {
        inputs: Array.flatMap(panels, (panel) =>
          panel.name === plan.name
            ? choosingPackage(brought(words, panel.fields), panel, plan, serversOf(servers, delivery))
            : [],
        ),
      },
    ),
  ];
};

export const DeliveryInputs = <M, Stock extends View.Children<M>[number]>(
  h: Html.H<M>,
  words: Wording,
  texts: StaffTexts,
  form: Fields.Parts<Values>,
  {
    choices: { panels, welcomeTemplates },
    servers,
  }: { readonly choices: CatalogChoices; readonly servers: ReadonlyArray<PackageServer> },
  marks: Marks<M>,
  /** How many are left, which holds at once and is changed on its own. */
  stock: Stock,
) => {
  const own = texts.catalog.products;
  const fields = Fields.of(h, words, form);
  const { vocabulary } = words.messages;
  const { whole } = form;
  const { delivery, kind, place } = whole.value;

  /** What an add-on changes at the account of its service. */
  const feature = (chosen: Extract<Values["delivery"], { readonly _tag: "Feature" }>) => {
    const cell = (key: "key" | "value") => ({
      path: `delivery.feature.${key}`,
      value: chosen.feature[key],
      set: (text: string): Values => ({
        ...whole.value,
        delivery: { ...chosen, feature: { ...chosen.feature, [key]: text } },
      }),
    });
    return [
      fields.text(cell("key"), { label: own.featureKey, hint: own.featureKeyHint }),
      fields.text(cell("value"), { label: own.featureValue, hint: own.featureValueHint }),
    ];
  };

  const accounts = Record.fromEntries(Array.map(panels, (panel) => [panel.name, blankPlan(panel)]));
  const ways: ReadonlyArray<{ readonly value: string; readonly label: string }> = [
    { value: "Staff", label: own.noPanel },
    ...(place === null ? [{ value: "Feature" as const, label: own.feature }] : []),
    ...Array.map(
      Array.filter(
        panels,
        ({ enabled, name }) => enabled || (delivery._tag === "Account" && delivery.plan.name === name),
      ),
      ({ label, name }) => ({ value: name, label: words.translate(label) }),
    ),
  ];
  const mails = Array.map(welcomeTemplates, ({ id, name }) => ({ value: id, label: name }));
  const mail = (part: "farewellTemplateId" | "welcomeTemplateId", label: string) =>
    Array.isReadonlyArrayNonEmpty(mails) &&
    fields.optionalSelect(fields.cell(part), { label, none: own.usualWelcome, options: mails });

  return [
    fields.group(
      "ordering",
      { label: own.ordering },
      fields.select(fields.cell("kind"), {
        label: own.kind,
        options: named(vocabulary.productKind, ProductKind.literals),
      }),
      place !== null &&
        fields.checkbox(fields.cell("requireDomain"), {
          label: kind === "server" ? own.requireHostname : own.requireDomain,
        }),
      place !== null &&
        kind !== "server" &&
        fields.optionalText(fields.cell("temporaryUnder"), {
          label: own.temporaryUnder,
          hint: own.temporaryUnderHint,
        }),
      stock,
      marks(["kind", "requireDomain", "temporaryUnder"]),
    ),
    fields.group(
      "setUp",
      { label: own.setup },
      fields.select(fields.cell("setup"), { label: own.when, options: named(vocabulary.setup, Setup.literals) }),
      fields.select(
        {
          path: "delivery",
          value: delivery._tag === "Account" ? delivery.plan.name : delivery._tag,
          set: (way): Values => {
            const plan = accounts[way];
            return {
              ...whole.value,
              delivery:
                plan === undefined
                  ? withoutPanel[way === "Feature" ? way : "Staff"]
                  : { _tag: "Account", plan, serverGroup: "" },
            };
          },
        },
        { label: own.panel, options: ways },
      ),
      mail("welcomeTemplateId", own.welcome),
      ...AccountInputs(h, words, texts, form, { panels, servers }),
      ...(delivery._tag === "Feature" ? feature(delivery) : []),
      marks(["setup", "delivery", "welcomeTemplateId"]),
    ),
    fields.group(
      "ending",
      { label: own.ending },
      fields.optionalInteger(fields.cell("termDays"), {
        label: own.termDays,
        hint: own.termDaysHint,
        none: own.noTerm,
      }),
      mail("farewellTemplateId", own.farewell),
      place === null && fields.checkbox(fields.cell("suspendsParent"), { label: own.suspendsParent }),
      marks(["termDays", "farewellTemplateId", "suspendsParent"]),
    ),
  ] as const;
};
