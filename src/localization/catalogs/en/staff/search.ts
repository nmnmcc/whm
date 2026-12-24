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
  /** What one of a kind is called that has no page of its own. */
  nouns: { contact: "Contact", payment: "Payment", card: "Stored card", mistake: "Error of wsctl" },
  changed: "Last activity",
  /** How many there are at least, if they were not all counted. */
  atLeast: (count: string) => `${count}+`,
};
