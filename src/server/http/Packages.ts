import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import * as Packages from "../Packages.ts";
import { explained } from "./Elsewhere.ts";

export const PackagesLive = HttpApiBuilder.group(Api, "packages", (handlers) =>
  handlers.handleAll({
    packages: ({ params }) => explained(Packages.view(params.id)),
    importPackages: ({ params, payload }) => explained(Packages.take(params.id, payload)),
  }),
);
