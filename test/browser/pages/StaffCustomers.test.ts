/** Every page for staff about customers, their services, domains and orders. */
import { layer } from "@effect/vitest";

import { services, walking } from "../walk.ts";
import { everything, nothingToChange } from "./staff.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })(
  "The pages about customers, their services, domains and orders",
  (it) => {
    it.effect("are right for an administrator", () => everything("customers"), { timeout: walking });

    it.effect("offer nothing to change to who may only look", () => nothingToChange("customers"), { timeout: walking });
  },
);
