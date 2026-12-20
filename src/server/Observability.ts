/**
 * How wsctl tells those who run it what it does: a log, and for whoever
 * collects them also traces and metrics. The variables of OpenTelemetry say
 * where they go to.
 */
import { NodeHttpClient } from "@effect/platform-node";
import { Array, Console, Effect, ErrorReporter, Layer, Logger, Stdio } from "effect";
import { UrlParams } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";

import packageJson from "../../package.json" with { type: "json" };

/** Writes the lines of a moment at once, as a busy server has many of them. */
const lines = Logger.batched(Logger.formatLogFmt, {
  window: "100 millis",
  flush: (several) => Console.log(Array.join(several, "\n")),
});

/** The log is for people in a terminal, and has one line for each event elsewhere, where programs read it. */
const log = Layer.unwrap(
  Stdio.Stdio.use(({ stdoutIsTerminal }) =>
    Effect.map(stdoutIsTerminal, (isTerminal) =>
      Logger.layer([isTerminal ? Logger.consolePretty() : lines, Logger.tracerLogger]),
    ),
  ),
);

/** Logs what went wrong where the one who asked gets to know only that something did. */
export const reports = ErrorReporter.layer([
  ErrorReporter.make(({ cause, fiber }) => {
    Effect.runForkWith(fiber.context)(Effect.logError("A request failed", cause));
  }),
]);

/**
 * Nothing is sent before `OTEL_EXPORTER_OTLP_ENDPOINT` says where to, and
 * `OTEL_TRACES_EXPORTER`, `OTEL_METRICS_EXPORTER` and `OTEL_LOGS_EXPORTER` say what.
 */
const telemetry = Otlp.layerFromConfig({
  resource: { serviceName: "wsctl", serviceVersion: packageJson.version },
}).pipe(Layer.provide([OtlpSerialization.layerProtobuf, NodeHttpClient.layerUndici]));

/** What stands behind a question mark may be the key of a ticket, a credential, or what someone looks for. */
const discretion = Layer.succeed(UrlParams.CurrentRedactedNames, [/^/u]);

export const layer = Layer.mergeAll(telemetry, reports, discretion).pipe(Layer.provideMerge(log));
