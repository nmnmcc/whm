/** Requests and answers as they go between the service worker, the page around the demo, and its thread. */
import { Schema } from "effect";
import { Transferable } from "effect/workers";

export const Request = Schema.Struct({
  method: Schema.Literals(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]),
  url: Schema.String,
  headers: Schema.Record(Schema.String, Schema.String),
  body: Transferable.Uint8Array,
});
export type Request = typeof Request.Type;

export const Answer = Schema.Struct({
  status: Schema.Int,
  headers: Schema.Record(Schema.String, Schema.String),
  body: Transferable.Uint8Array,
});
