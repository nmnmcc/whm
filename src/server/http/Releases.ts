import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Releases from "../Releases.ts";

export const ReleasesLive = HttpApiBuilder.group(Api, "releases", (handlers) =>
  handlers.handleAll({ newRelease: () => Releases.newer }),
);
