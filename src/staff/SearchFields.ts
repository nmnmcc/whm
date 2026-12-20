/** What search engines show of a page, in the form of what the page is about. */
import type * as Fields from "#components/Fields";
import * as Form from "#components/Form";
import { noSearchTexts, type SearchTexts } from "#domain/SearchTexts";
import type { StaffTexts } from "#localization/catalogs/en/staff/index";

export const searchFields = <M, Whole extends object>(
  fields: Fields.Fields<M, Whole>,
  { searchTexts: own }: StaffTexts["catalog"],
  { path, set, value = noSearchTexts }: Form.Cell<SearchTexts | undefined, Whole>,
) => {
  const cell: Form.Cell<SearchTexts, Whole> = { path, set, value };
  return fields.group(
    path,
    { label: own.about, hint: own.hint },
    fields.translated(Form.at(cell, "title"), { label: own.title }),
    fields.translated(Form.at(cell, "description"), { label: own.description, rows: 2 }),
  );
};
