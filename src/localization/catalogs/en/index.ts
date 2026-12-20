import type { Messages } from "../../Messages.ts";
import { document } from "./document.ts";
import { mail } from "./mail.ts";
import { activity, credit, installation, invoice, suspension } from "./records.ts";
import { report } from "./report.ts";
import { rule } from "./rules.ts";
import { modules, settings } from "./settings.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const messages: Messages = {
  activity,
  credit,
  document,
  installation,
  invoice,
  mail,
  modules,
  report,
  rule,
  settings,
  statement,
  suspension,
  vocabulary,
};
