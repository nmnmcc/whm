/** The fields for how invoices and quotes look on paper. */
import { Array } from "effect";

import type * as Fields from "#components/Fields";
import { PaperChoice } from "#domain/Documents";
import type { SettingsForm } from "#domain/Settings";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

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
      fields.checkbox(cell("documentsNameAccount"), said("documentsNameAccount")),
    ),
    fields.group(
      "files",
      { label: groups.files },
      fields.text(cell("documentFileName"), said("documentFileName")),
      fields.checkbox(cell("mailsCarryDocuments"), said("mailsCarryDocuments")),
    ),
  ];
};
