/** Everything wsctl does for browsers and for programs. */
import { JsonSchema, Schema } from "effect";
import { HttpApi, OpenApi } from "effect/http-api";

import packageJson from "../../../package.json" with { type: "json" };
import { Event } from "../Hooks.ts";
import { CustomerSide } from "./CustomerSide.ts";
import { StaffSide } from "./StaffSide.ts";

const json = (schema: JsonSchema.JsonSchema) => ({ "application/json": { schema } });

/** Adds to the description of what is called what wsctl itself calls: the programs that hooks lead to. */
const withEvents = (description: Record<string, unknown>) => {
  const { definitions, dialect, schema } = Schema.toJsonSchemaDocument(Schema.toCodecJson(Event), {
    referencePolicy: () => undefined,
  });
  const {
    schemas: [event],
  } = JsonSchema.toMultiDocumentOpenApi3_1({ dialect, definitions, schemas: [schema] });
  return {
    ...description,
    webhooks: {
      event: {
        post: {
          summary: "Something happened that a hook waits for",
          description:
            "Signed as Standard Webhooks says: webhook-signature has one or more signatures, each v1 and a comma before the HMAC-SHA256 of webhook-id, webhook-timestamp and the body with dots between them, in Base64. The key is the secret of the hook without whsec_, read as Base64. Any status from 200 to 299 says that it has arrived. With 410 wsctl does not try again, and with any other it does.",
          requestBody: { required: true, content: json(event) },
          responses: { "2XX": { description: "It has arrived." } },
        },
      },
    },
  };
};

export class Api extends HttpApi.make("wsctl")
  .addHttpApi(CustomerSide)
  .addHttpApi(StaffSide)
  .annotateMerge(
    OpenApi.annotations({
      title: packageJson.productName,
      version: packageJson.version,
      description: "Billing, provisioning and support.",
      transform: withEvents,
    }),
  )
  // What stands in an address is short, so that all that is wrong with it is found at once.
  .annotate(HttpApi.ParamsParseOptions, { errors: "all" })
  .annotate(HttpApi.QueryParseOptions, { errors: "all" }) {}
