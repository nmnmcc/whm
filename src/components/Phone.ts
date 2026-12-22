/** What a field for a telephone number says of it: how it may be written, and how it was understood. */
import { Option, pipe, Schema } from "effect";

import { dialledIn, Phone } from "#domain/Phone";

import type { Texted } from "./Fields.ts";
import type { Wording } from "./Words.ts";

const read = Schema.decodeOption(Phone);

/** A number without a calling code is read as it is dialled in the country of the address. Whoever writes it sees what comes of that. */
export const dialled = (
  { format, messages: { common } }: Wording,
  written: string | null,
  address: { readonly country: string } | null,
  hint = common.phoneHint,
) =>
  ({
    type: "tel",
    hint: pipe(
      Option.fromNullOr(written),
      Option.filter((text) => !/^\s*[+＋]/.test(text)),
      Option.flatMap((text) => read(dialledIn(address?.country, text))),
      Option.match({ onNone: () => hint, onSome: (phone) => common.phoneRead(format.phone(phone)) }),
    ),
  }) satisfies Partial<Texted>;
