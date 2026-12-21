/** The field for the name that someone would like to have. It also works before the script runs. */
import { Button } from "@nmnmcc/material/Button";
import { Icon } from "@nmnmcc/material/Icon";
import type { Html } from "effect/ui/html";

import type { Wording } from "#components/Words";

import { CustomerRoute } from "../../routes.ts";
import type { StoreTexts } from "./Shelf.ts";

export const SearchForm = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { domain }: StoreTexts,
  {
    category,
    name = "",
    problem,
  }: {
    readonly name?: string | undefined;
    /** The category that the extensions were narrowed down to before. */
    readonly category?: string | undefined;
    /** What is wrong with the name, if it cannot be one. */
    readonly problem?: string | undefined;
  },
) => {
  const id = h.id("problem");
  return h.form
    .class("stack")
    .attrs({ method: "get", action: CustomerRoute.DomainSearch.href(), role: "search" })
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
        // The category that is shown stays when someone looks for another name.
        category !== undefined && h.input.attrs({ type: "hidden", name: "category", value: category }),
        Button(h, { label: common.search, type: "submit" }),
      ),
      problem !== undefined && h.p.id(id).class("group-problem").children(problem),
    );
};
