/** Every page for staff about tickets, projects, content, logs and the work of each. */
import { layer } from "@effect/vitest";

import { services, walking } from "../walk.ts";
import { everything, nothingToChange } from "./staff.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })(
  "The pages about tickets, projects, content, logs and the work of each",
  (it) => {
    it.effect("are right for an administrator", () => everything("work"), { timeout: walking });

    it.effect("offer nothing to change to who may only look", () => nothingToChange("work"), { timeout: walking });
  },
);
