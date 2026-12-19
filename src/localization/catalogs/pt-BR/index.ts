import type { Messages } from "../../Messages.ts";
import { activity, credit, invoice } from "./records.ts";
import { rule } from "./rules.ts";

export const messages: Messages = { activity, credit, invoice, rule };
