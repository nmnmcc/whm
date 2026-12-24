import type { Messages } from "../../Messages.ts";
import { document } from "./document.ts";
import { feed } from "./feed.ts";
import { ideas } from "./ideas.ts";
import { mail } from "./mail.ts";
import {
  activity,
  credit,
  device,
  event,
  handWork,
  installation,
  invoice,
  objection,
  serverFields,
  suspension,
} from "./records.ts";
import { report } from "./report.ts";
import { denial, rule } from "./rules.ts";
import { modules, settings } from "./settings.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const messages: Messages = {
  activity,
  credit,
  denial,
  device,
  document,
  event,
  handWork,
  ideas,
  feed,
  installation,
  serverFields,
  invoice,
  mail,
  modules,
  objection,
  report,
  rule,
  settings,
  statement,
  suspension,
  vocabulary,
};
