/** What the pages for customers and those for staff have in common. */
import type { SharedMessages } from "../../Messages.ts";
import { common } from "./common.ts";
import { entrance } from "./entrance.ts";
import { credit, suspension } from "./records.ts";
import { rule } from "./rules.ts";
import { vocabulary } from "./vocabulary.ts";

export const shared: SharedMessages = { common, credit, entrance, rule, suspension, vocabulary };
