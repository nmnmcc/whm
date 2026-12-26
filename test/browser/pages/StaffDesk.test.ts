/** Every page for staff about tickets and projects. */
import { layer } from "@effect/vitest";

import { services, walking } from "../walk.ts";
import { everything, nothingToChange } from "./staff.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The pages about tickets and projects", (it) => {
  it.effect("are right for an administrator", () => everything("desk"), { timeout: walking });

  it.effect("offer nothing to change to who may only look", () => nothingToChange("desk"), { timeout: walking });
});
