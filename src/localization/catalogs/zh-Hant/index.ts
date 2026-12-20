import type { Messages } from "../../Messages.ts";
import { document } from "./document.ts";
import { mail } from "./mail.ts";
import { activity, credit, handWork, installation, invoice, suspension } from "./records.ts";
import { report } from "./report.ts";
import { rule } from "./rules.ts";
import { modules, settings } from "./settings.ts";
import { vocabulary } from "./vocabulary.ts";

export const messages: Messages = {
  activity,
  credit,
  document,
  handWork,
  installation,
  invoice,
  mail,
  modules,
  report,
  rule,
  settings,
  suspension,
  vocabulary,
};
