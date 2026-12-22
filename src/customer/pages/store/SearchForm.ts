/** The field for the name that someone would like to have. It also works before the script runs. */
import { Button } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";
import type { Narrowing } from "#domain/Store";
import type { CustomerTexts } from "#localization/catalogs/en/customer/index";

import { CustomerRoute } from "../../routes.ts";

export const SearchForm = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { store: { domain }, titles }: CustomerTexts,
  {
    name = "",
    narrowing = {},
    problem,
  }: {
    readonly name?: string | undefined;
    /** What the last search was narrowed down to. */
    readonly narrowing?: Narrowing;
    /** What is wrong with the name, if it cannot be one. */
    readonly problem?: string | undefined;
  },
) => {
  const id = h.id("problem");
  const kept = (part: keyof Narrowing, value: string | number | undefined) =>
    value !== undefined && h.input.attrs({ type: "hidden", name: part, value: `${value}` });
  return h.form
    .class("stack")
    .attrs({
      method: "get",
      action: CustomerRoute.DomainSearch.href(),
      role: "search",
      "aria-label": titles.DomainSearch,
    })
    .children(
      h.div.class("row").children(
        h.label.class("search").children(
          Icon(h, "travel_explore"),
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
        kept("category", narrowing.category),
        kept("extension", narrowing.extension),
        kept("longest", narrowing.longest),
        Button(h, { label: common.search, type: "submit" }),
      ),
      problem !== undefined && h.p.id(id).class("group-problem").children(problem),
    );
};
