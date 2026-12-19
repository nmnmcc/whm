import type { Messages } from "../../Messages.ts";
import { activity, credit, invoice, suspension } from "./records.ts";
import { rule } from "./rules.ts";
import { vocabulary } from "./vocabulary.ts";

export const messages: Messages = { activity, credit, invoice, rule, suspension, vocabulary };
