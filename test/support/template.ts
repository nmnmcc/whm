import { Effect, Layer } from "effect";

import { layerTemplate } from "./database.ts";

/** Runs once, before every test. */
export default () => Effect.runPromise(Effect.scoped(Effect.asVoid(Layer.build(layerTemplate))));
