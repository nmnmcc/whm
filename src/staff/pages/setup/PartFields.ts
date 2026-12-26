/** The form for one part of the pages for customers, wherever on them it is. */
import { Array, Schema, Struct } from "effect";
import type { Html } from "effect/ui/html";

import { LinkButton } from "#components/Button";
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { MenuPage, type PagePart } from "#domain/Front";
import { nameOfNetwork, Network } from "#domain/Networks";
import { SettingsForm } from "#domain/Settings";
import type { RuleName } from "#domain/SettingsVersions";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { StaffRoute } from "../../routes.ts";
import { DraftSettings, saying, type Values } from "./SectionForm.ts";

type Link = Values["footerLinks"][number];

const blankLink: Link = { label: {}, url: "" };

/** The rules that say what is in a part. The others are filled with what is written elsewhere. */
const rulesOf = {
  header: ["pageHeader", "pageHeaderUntil"],
  menu: ["menu"],
  links: ["termsUrl", "privacyUrl", "footerLinks"],
  accounts: ["socialAccounts"],
  footer: ["pageFooter"],
  headline: ["startHeadline", "startText"],
  panels: ["startPanels"],
} as const satisfies { readonly [Part in PagePart]?: ReadonlyArray<RuleName> };

const Written = Schema.Literals(Struct.keys(rulesOf));
export const isWritten = Schema.is(Written);

export const PartForm = Form.about("PartForm", Schema.Struct({ part: Written }), {
  input: SettingsForm,
  command: DraftSettings,
  args: (rules, { part }) => ({ payload: Struct.pick(rules, rulesOf[part]) }),
  // Another part has another form in the place of this one.
  loses: () => "front",
});

/** Where it is written what the other parts show. */
export const elsewhere = {
  domains: "Extensions",
  products: "Products",
  status: "NetworkIssues",
  news: "Announcements",
  help: "Articles",
} as const satisfies Record<Exclude<PagePart, typeof Written.Type>, StaffRoute["_tag"]>;

/** The way to what a part shows. */
export const Elsewhere = <M>(h: Html.H<M>, { titles }: StaffTexts, part: keyof typeof elsewhere) => {
  const place = elsewhere[part];
  return LinkButton(h, { label: titles[place], href: StaffRoute[place].href() });
};

export const partFields = <M>(
  h: Html.H<M>,
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  part: typeof Written.Type,
) => {
  const { front, pages, settings } = texts.setup;
  const { cell } = fields;
  const said = saying(texts);
  const linkFields = (label: Form.Cell<Link["label"], Values>, url: Form.Cell<string, Values>) =>
    [
      fields.translated(label, { label: settings.linkText }),
      fields.text(url, { label: settings.linkUrl, type: "url" }),
    ] as const;
  const ownLink = ({ path, set, value }: Form.Cell<Values["menu"][number], Values>) => {
    if (value._tag === "Page") return [];
    const link = { path, set, value };
    return linkFields(Form.at(link, "label"), Form.at(link, "url"));
  };
  return {
    header: () => [
      fields.translated(cell("pageHeader"), { label: front.text, rows: 3 }),
      fields.optionalDay(cell("pageHeaderUntil"), { label: front.lastDay }),
    ],
    menu: () => [
      fields.entries(cell("menu"), {
        ...said("menu"),
        add: settings.addEntry,
        blank: { _tag: "Link", ...blankLink },
        isOrdered: true,
        entry: (entry) =>
          h.div.class("stack").children(
            fields.select(
              {
                path: `${entry.path}._tag`,
                value: entry.value._tag === "Page" ? entry.value.page : "Link",
                set: (chosen) =>
                  entry.set(chosen === "Link" ? { _tag: "Link", ...blankLink } : { _tag: "Page", page: chosen }),
              },
              {
                label: settings.leadsTo,
                options: [
                  ...Array.map(MenuPage.literals, (value) => ({ value, label: pages[value] })),
                  { value: "Link", label: settings.ownLink },
                ],
              },
            ),
            ...ownLink(entry),
          ),
      }),
    ],
    links: () => [
      fields.optionalText(cell("termsUrl"), { ...said("termsUrl"), type: "url" }),
      fields.optionalText(cell("privacyUrl"), { ...said("privacyUrl"), type: "url" }),
      fields.entries(cell("footerLinks"), {
        label: front.ownLinks,
        add: settings.addLink,
        blank: blankLink,
        isOrdered: true,
        entry: (link) => h.div.class("stack").children(...linkFields(Form.at(link, "label"), Form.at(link, "url"))),
      }),
    ],
    accounts: () => [
      fields.entries(cell("socialAccounts"), {
        ...said("socialAccounts"),
        add: settings.addAccount,
        blank: { network: "mastodon" as const, url: "" },
        isOrdered: true,
        entry: (account) =>
          h.div.class("stack").children(
            fields.select(Form.at(account, "network"), {
              label: settings.network,
              options: Array.map(Network.literals, (value) => ({ value, label: nameOfNetwork(value) })),
            }),
            fields.text(Form.at(account, "url"), { label: settings.linkUrl, type: "url" }),
          ),
      }),
    ],
    footer: () => [fields.translated(cell("pageFooter"), { label: front.text, rows: 3 })],
    headline: () => [
      fields.translated(cell("startHeadline"), { label: front.headline }),
      fields.translated(cell("startText"), { label: front.text, rows: 3 }),
    ],
    panels: () => [
      fields.entries(cell("startPanels"), {
        label: front.parts.panels,
        add: front.addPanel,
        blank: { title: {}, text: {}, url: null },
        isOrdered: true,
        entry: (panel) =>
          h.div
            .class("stack")
            .children(
              fields.translated(Form.at(panel, "title"), { label: front.panelTitle }),
              fields.translated(Form.at(panel, "text"), { label: front.text, rows: 3 }),
              fields.optionalText(Form.at(panel, "url"), { label: front.panelUrl, type: "url" }),
            ),
      }),
    ],
  }[part]();
};
