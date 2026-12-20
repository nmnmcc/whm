/** Where the pictures are that the texts of the operator show. */
import { Route } from "effect/ui";

import { PictureId } from "#domain/Ids";

export const PictureRoute = Route.union({ Picture: Route.make("/api/pictures/:id", { params: { id: PictureId } }) });
