/** What a report of an import says of a record, in the words of a language. The pages and the command line say the same. */
import { Match } from "effect";

import type { ImportFault, ImportRemark } from "#domain/Imports";

import type { imports } from "./catalogs/en/staff/imports.ts";
import type { Format } from "./Format.ts";
import type { SharedMessages } from "./Messages.ts";

type Texts = Pick<typeof imports, "fault" | "remark">;

interface Wording {
  readonly format: Format;
  readonly messages: Pick<SharedMessages, "common" | "rule">;
}

export const importFaultText = (
  fault: ImportFault,
  { format, messages: { common, rule: rules } }: Wording,
  texts: Texts,
): string =>
  Match.valueTags(fault, {
    ...texts.fault(format),
    Field: ({ problem }) => Match.valueTags(problem, common.problem(format)),
    Rule: ({ rule }) => rules[rule],
  });

export const importRemarkText = (remark: ImportRemark, format: Format, texts: Texts): string =>
  Match.valueTags(remark, texts.remark(format));
