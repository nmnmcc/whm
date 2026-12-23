/** Every page for staff about what is set up. */
import { layer } from "@effect/vitest";

import { services, walking } from "../walk.ts";
import { everything, nothingToChange } from "./staff.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The pages about what is set up", (it) => {
  it.effect("are right for an administrator", () => everything("setup"), { timeout: walking });

  it.effect("offer nothing to change to who may only look", () => nothingToChange("setup"), { timeout: walking });
});
