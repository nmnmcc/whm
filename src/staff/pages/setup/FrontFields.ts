/** The fields for the first page of visitors, and for what stands around every page. */
import { Array, Option } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { MenuPage, StartPart } from "#domain/Front";
import { nameOfNetwork, Network } from "#domain/Networks";
import type { SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

type Values = typeof SettingsForm.Encoded;
type Link = Values["footerLinks"][number];

const blankLink: Link = { label: {}, url: "" };

const linkFields = <M>(
  { setup: { settings } }: StaffTexts,
  fields: Fields.Fields<M, Values>,
  label: Form.Cell<Link["label"], Values>,
  url: Form.Cell<string, Values>,
) => [
  fields.translated(label, { label: settings.linkText }),
  fields.text(url, { label: settings.linkUrl, type: "url" }),
];

/** What visitors find on the first page. */
export const frontFields = <M>(
  h: Html.H<M>,
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  said: (name: keyof Values) => Fields.Labelled,
) => {
  const { front, settings } = texts.setup;
  const { cell } = fields;
  const parts = cell("startParts");
  const missing = Array.findFirst(StartPart.literals, (part) => !Array.contains(parts.value, part));
  return [
    fields.group(
      "top",
      { label: settings.groups.top },
      fields.translated(cell("startHeadline"), said("startHeadline")),
      fields.translated(cell("startText"), { ...said("startText"), rows: 3 }),
    ),
    fields.entries(parts, {
      ...said("startParts"),
      add: front.addPart,
      blank: Option.getOrElse(missing, () => "panels" as const),
      isOrdered: true,
      entry: (part) =>
        fields.select(part, {
          label: front.part,
          options: Array.map(StartPart.literals, (value) => ({ value, label: front.parts[value] })),
        }),
    }),
    fields.entries(cell("startPanels"), {
      ...said("startPanels"),
      add: front.addPanel,
      blank: { title: {}, text: {}, url: null },
      isOrdered: true,
      entry: (panel) =>
        h.div
          .class("stack")
          .children(
            fields.translated(Form.at(panel, "title"), { label: front.panelTitle }),
            fields.translated(Form.at(panel, "text"), { label: front.panelText, rows: 3 }),
            fields.optionalText(Form.at(panel, "url"), { label: front.panelUrl, type: "url" }),
          ),
    }),
  ];
};

/** The menu, the foot, and the texts above and below every page. */
export const frameFields = <M>(
  h: Html.H<M>,
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  said: (name: keyof Values) => Fields.Labelled,
) => {
  const { pages, settings } = texts.setup;
  const { cell } = fields;
  const ownLink = ({ path, set, value }: Form.Cell<Values["menu"][number], Values>) => {
    if (value._tag === "Page") return [];
    const link = { path, set, value };
    return linkFields(texts, fields, Form.at(link, "label"), Form.at(link, "url"));
  };
  return [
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
    fields.entries(cell("footerLinks"), {
      ...said("footerLinks"),
      add: settings.addLink,
      blank: blankLink,
      isOrdered: true,
      entry: (link) =>
        h.div.class("stack").children(...linkFields(texts, fields, Form.at(link, "label"), Form.at(link, "url"))),
    }),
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
    fields.group(
      "frameTexts",
      { label: settings.groups.frameTexts },
      fields.translated(cell("pageHeader"), { ...said("pageHeader"), rows: 3 }),
      fields.translated(cell("pageFooter"), { ...said("pageFooter"), rows: 3 }),
    ),
  ];
};
