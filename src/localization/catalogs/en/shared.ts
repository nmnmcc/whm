/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { document } from "./document.ts";
import { entrance } from "./entrance.ts";
import { metering } from "./metering.ts";
import { activity, credit, device, invoice, objection, suspension } from "./records.ts";
import { registry } from "./registry.ts";
import { denial, rule } from "./rules.ts";
import { statement } from "./statement.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = {
  activity,
  common,
  credit,
  denial,
  device,
  document,
  entrance,
  invoice,
  machine: {
    title: "Machine",
    reinstallQuestion: (name) => `Reinstall ${name}`,
    reinstallConsequence: "All data on its disks is deleted; the address stays",
  },
  metering,
  network: {
    availability: "Availability over 90 days",
    fine: "No outage",
    on: (state, days) => `${state}: ${days}`,
  },
  objection,
  registry,
  rule,
  statement,
  suspension,
  vocabulary,
};
