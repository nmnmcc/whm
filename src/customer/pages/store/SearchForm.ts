/** The field for the name that someone would like to have. It also works before the script runs. */
import type { Html } from "effect/ui/html";

import { Button } from "#components/Button";
import type { Wording } from "#components/Words";
import type { Narrowing } from "#domain/Store";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";

export const SearchForm = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { store: { domain }, titles }: CustomerTexts,
  {
    action = CustomerRoute.DomainSearch.href(),
    name = "",
    narrowing = {},
    problem,
  }: {
    /** The page that says what was found, if that is not the one of the store. */
    readonly action?: string;
    readonly name?: string | undefined;
    /** What the last search was narrowed down to. */
    readonly narrowing?: Omit<Narrowing, "category">;
    /** What is wrong with the name, if it cannot be one. */
    readonly problem?: string | undefined;
  },
) => {
  const id = h.id("problem");
  const kept = (part: "extension" | "longest", value: string | number | undefined) =>
    value !== undefined && h.input.attrs({ type: "hidden", name: part, value: `${value}` });
  return h.form
    .attrs({
      method: "get",
      action,
      role: "search",
      "aria-label": titles.DomainSearch,
    })
    .children(
      h.div.class("finding-line").children(
        h.label.class("box").children(
          h.input.attrs({
            type: "text",
            name: "name",
            value: name,
            placeholder: domain.wanted,
            "aria-label": domain.wanted,
            autocomplete: "off",
            autocapitalize: "none",
            spellcheck: "false",
            "aria-invalid": problem === undefined ? undefined : "true",
            "aria-describedby": problem === undefined ? undefined : id,
          }),
        ),
        // It stays so when someone looks for another name.
        kept("extension", narrowing.extension),
        kept("longest", narrowing.longest),
        // It is the end of the line, and not what one comes to a page for.
        Button(h, { label: common.search, type: "submit" }),
      ),
      problem !== undefined && h.p.id(id).class("group-problem").children(problem),
    );
};
