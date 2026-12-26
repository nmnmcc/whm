/** Every page for staff about content and logs. */
import { layer } from "@effect/vitest";

import { services, walking } from "../walk.ts";
import { everything, nothingToChange } from "./staff.ts";

layer(services, { timeout: "2 minutes", excludeTestServices: true })("The pages about content and logs", (it) => {
  it.effect("are right for an administrator", () => everything("content"), { timeout: walking });

  it.effect("offer nothing to change to who may only look", () => nothingToChange("content"), { timeout: walking });
});
