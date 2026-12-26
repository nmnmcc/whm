import { Effect, String } from "effect";
import { Digest } from "effect/crypto";
import { Hex } from "effect/encoding";
import { Etag, HttpServerRequest, HttpServerResponse } from "effect/http";
import { HttpApiBuilder } from "effect/http-api";

import { Api } from "#domain/api/Api";

import { dispositionOf } from "../Attachments.ts";
import {
  correctionPdf,
  correctionXml,
  invoicePdf,
  invoicesInFile,
  invoicesPdf,
  invoiceXml,
  ownCorrectionPdf,
  ownCorrectionXml,
  ownInvoicePdf,
  ownInvoicesPdf,
  ownInvoiceXml,
  ownQuotePdf,
  quotePdf,
  receiptPdf,
  samplePdf,
} from "../documents/Documents.ts";
import type { Enclosure } from "../mail/Enclosures.ts";
import { inquiry } from "../Operation.ts";
import { readOwn } from "./Account.ts";

/**
 * Sends a document to be saved. The same document is always the same file, so
 * whoever has it already is told so and does not load it again.
 */
export const send = Effect.fnUntraced(function* ({ content, name, type }: Enclosure) {
  const { headers } = yield* HttpServerRequest.HttpServerRequest;
  const digest = yield* Effect.orDie(Digest.Digest.use((crypto) => crypto.digest(Digest.sha256, content)));
  const etag = Etag.toString({ _tag: "Strong", value: Hex.encode(digest) });
  const shared = { "cache-control": "private, no-cache", etag };
  return String.includes(etag)(headers["if-none-match"] ?? "")
    ? HttpServerResponse.empty({ status: 304, headers: shared })
    : HttpServerResponse.uint8Array(content, {
        contentType: type,
        headers: { ...shared, "content-disposition": dispositionOf(name), "x-content-type-options": "nosniff" },
      });
});

export const DocumentsLive = HttpApiBuilder.group(Api, "documents", (handlers) =>
  handlers.handleAll({
    invoice: ({ params }) => Effect.flatMap(readOwn(ownInvoicePdf(params.id)), send),
    invoices: ({ query }) => Effect.flatMap(readOwn(ownInvoicesPdf(query)), send),
    correction: ({ params }) => Effect.flatMap(readOwn(ownCorrectionPdf(params.id)), send),
    invoiceXml: ({ params }) => Effect.flatMap(readOwn(ownInvoiceXml(params.id, params.syntax)), send),
    correctionXml: ({ params }) => Effect.flatMap(readOwn(ownCorrectionXml(params.id, params.syntax)), send),
    quote: ({ params }) => Effect.flatMap(readOwn(ownQuotePdf(params.id)), send),
  }),
);

export const StaffDocumentsLive = HttpApiBuilder.group(Api, "staffDocuments", (handlers) =>
  handlers.handleAll({
    invoice: ({ params }) => Effect.flatMap(inquiry(invoicePdf(params.id)), send),
    correction: ({ params }) => Effect.flatMap(inquiry(correctionPdf(params.id)), send),
    invoiceXml: ({ params }) => Effect.flatMap(inquiry(invoiceXml(params.id, params.syntax)), send),
    correctionXml: ({ params }) => Effect.flatMap(inquiry(correctionXml(params.id, params.syntax)), send),
    quote: ({ params }) => Effect.flatMap(inquiry(quotePdf(params.id)), send),
    receipt: ({ params }) => Effect.flatMap(inquiry(receiptPdf(params.id)), send),
    invoices: ({ query }) => Effect.flatMap(inquiry(invoicesPdf(query)), send),
    invoicesInFile: ({ query }) => inquiry(invoicesInFile(query)),
    sample: ({ query }) => Effect.flatMap(inquiry(samplePdf(query.language)), send),
  }),
);
