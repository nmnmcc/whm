import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

/** The one search for everything. */
export const search = {
  label: "Search everything",
  /** What is announced while someone types. */
  found: (count: Count) => plural(count, { one: `${count.text} result`, other: `${count.text} results` }),
  pages: "Pages",
  cards: "Stored cards",
  tooShort: "At least three letters",
  nothing: "No results",
  all: "Show all results",
  list: "Show whole list",
};
