/** What a program can do, in the calls that it takes. */
import { LinkButton } from "@nmnmcc/material/Button";
import { Array } from "effect";

import { entries } from "../Manual.ts";
import { calls } from "../Reference.ts";
import type { Section } from "./Reader.ts";

/** The guide to the API has them too, and says where the names come from. */
const steps = [
  [
    "write",
    `curl "$WSCTL/api/staff/customers/$CUSTOMER/invoices" \\
  --header "Authorization: Bearer $KEY" \\
  --json '{
    "due": "2027-01-31", "notes": "",
    "lines": [{ "description": "Consulting, 2 hours",
                "amount": 18000, "taxable": true }]
  }'`,
  ],
  [
    "issue",
    `curl "$WSCTL/api/staff/invoices/$INVOICE/issue" \\
  --header "Authorization: Bearer $KEY" \\
  --json '{ "announce": true }'`,
  ],
  [
    "print",
    `curl "$WSCTL/api/staff/invoices/$INVOICE/document" \\
  --header "Authorization: Bearer $KEY" --output invoice.pdf`,
  ],
] as const;

export const Program: Section = (h, to, { format, words: { api } }) =>
  h.section
    .class("calm program")
    .children(
      h.div
        .class("program-title")
        .children(
          h.h2.class("poster").children(api.title),
          h.p.class("lead").children(api.about),
          h.p.class("program-calls").children(api.calls(format.count(calls))),
          LinkButton(h, { label: api.read, color: "tonal", icon: "search", href: to(entries.api) }),
        ),
      h.ol
        .class("terminal steps")
        .children(
          Array.map(steps, ([step, code]) =>
            h.li.children(h.h3(api[step]), h.pre.attrs({ translate: "no", lang: "en" }).children(h.code(code))),
          ),
        ),
    );
