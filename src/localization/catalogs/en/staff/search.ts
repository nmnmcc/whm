import { type Count, pluralOf } from "../../../Plural.ts";

const plural = pluralOf("en");

/** The one search for everything. */
export const search = {
  label: "Search everything",
  keys: "On every page, the key / opens the search.",
  /** What is announced while someone types. */
  found: (count: Count) => plural(count, { one: `${count.text} result`, other: `${count.text} results` }),
  pages: "Pages",
  cards: "Stored cards",
  tooShort: "Type at least three letters.",
  nothing: "Nothing was found.",
  all: "Show all that was found",
  list: "Show the whole list",
  what: "You find customers and their contacts by name, company, e-mail address, phone or VAT number, services by domain, user name or IP address, everything else by its number or name, payments by the number at the payment provider, and stored cards by their last four digits. An error of wsctl is found by the code that it showed.",
};
