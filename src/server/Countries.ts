/** The package that knows how addresses are written in each country. */
import { createRequire } from "node:module";

import type * as LibAddress from "lib-address";

// The module form of the package cannot be loaded, because it calls `require`.
export const library: typeof LibAddress = createRequire(import.meta.url)("lib-address");
