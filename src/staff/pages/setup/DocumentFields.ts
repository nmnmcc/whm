/** The fields for how invoices and quotes look on paper. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array } from "effect";
import type { Html } from "effect/ui/html";

import type * as Fields from "#components/Fields";
import { PaperChoice } from "#domain/Documents";
import type { Language } from "#domain/Language";
import type { SettingsForm } from "#domain/Settings";
import { addressIn, type SiteView } from "#domain/Site";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

import { addresses } from "../../Client.ts";

type Values = typeof SettingsForm.Encoded;

export const documentFields = <M>(
  texts: StaffTexts,
  fields: Fields.Fields<M, Values>,
  said: (name: keyof Values) => Fields.Labelled,
) => {
  const { paper } = texts.setup.documents;
  const { groups } = texts.setup.settings;
  const { cell } = fields;
  return [
    fields.group(
      "paper",
      { label: groups.paper },
      fields.select(cell("documentPaper"), {
        ...said("documentPaper"),
        options: Array.map(PaperChoice.literals, (value) => ({ value, label: paper[value] })),
      }),
      fields.integer(cell("documentLogoWidth"), said("documentLogoWidth")),
    ),
    fields.group(
      "documentTexts",
      { label: groups.documentTexts },
      fields.translated(cell("documentHeader"), { ...said("documentHeader"), rows: 2 }),
      fields.translated(cell("documentFooter"), { ...said("documentFooter"), rows: 3 }),
      fields.translated(cell("payTo"), { ...said("payTo"), rows: 3 }),
    ),
    fields.group(
      "files",
      { label: groups.files },
      fields.text(cell("documentFileName"), said("documentFileName")),
      fields.checkbox(cell("mailsCarryDocuments"), said("mailsCarryDocuments")),
    ),
  ];
};

/** A made-up invoice as a file, with the look that is in use. */
export const SampleDocument = <M>(
  h: Html.H<M>,
  { setup: { documents } }: StaffTexts,
  site: SiteView,
  language: Language,
) =>
  h.div.class("row").children(
    LinkButton(h, {
      label: documents.sample,
      icon: "picture_as_pdf",
      color: "tonal",
      href: addressIn(site, addresses.staffDocuments.sample({ query: { language } })),
    }).attrs({ rel: "external", download: "" }),
    h.p.class("faint").children(documents.sampleHint),
  );
