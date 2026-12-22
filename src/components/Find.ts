/** A field for what somebody looks for on another page. It works before any script has run. */
import { Button } from "@nmnmcc/material/Button";
import { TextField } from "@nmnmcc/material/TextField";
import type { Html } from "effect/ui/html";

import type { Wording } from "./Words.ts";

export const Find = <M>(
  h: Html.H<M>,
  { messages: { common } }: Wording,
  { address, label, sought }: { readonly address: string; readonly label: string; readonly sought: string },
) =>
  h.form
    .class("filter")
    .attrs({ method: "get", action: address, role: "search" })
    .children(
      TextField(h, {
        key: "search",
        name: "search",
        type: "search",
        label,
        value: sought,
        style: "outlined",
        maxLength: 100,
        counter: false,
        leading: "search",
      }),
      Button(h, { label: common.search, type: "submit" }),
    );
