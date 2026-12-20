/** How long things take and how often they go wrong. `Observability` tells it to whoever wants to know. */
import { type Clock, Duration, Effect, type Exit, Metric } from "effect";

/** In seconds, as OpenTelemetry wants it for requests. The rest of wsctl is measured by the same scale. */
const boundaries = [0.001, 0.0025, 0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 60];

const seconds = (name: string, description: string) =>
  Metric.histogram(name, { description, boundaries, attributes: { unit: "s" } });

/** What people and programs ask wsctl for, by method and status. */
export const requests = seconds("http.server.request.duration", "How long requests take to answer");

/** What wsctl asks other systems for, by host and by whether they answered. */
export const calls = seconds("wsctl.call.duration", "How long other systems take to answer");

/** Each try of a job, by whether the job was done then, will be tried again, or was given up. */
export const tries = seconds("wsctl.job.duration", "How long jobs take");

type Measure = typeof requests;
type Attributes = Readonly<Record<string, string>>;

const since = (clock: Clock.Clock, began: bigint): number =>
  Duration.toSeconds(Duration.nanos(clock.currentTimeNanosUnsafe() - began));

/** Begins to measure. What it answers ends that, and says what came of it. */
export const begin = (measure: Measure): Effect.Effect<(came: Attributes) => Effect.Effect<void>> =>
  Effect.clockWith((clock) =>
    Effect.sync(() => {
      const began = clock.currentTimeNanosUnsafe();
      return (came: Attributes) =>
        Effect.suspend(() => Metric.update(Metric.withAttributes(measure, came), since(clock, began)));
    }),
  );

/** Measures an effect by what came of it. */
export const measured =
  <A, E>(measure: Measure, cameOf: (exit: Exit.Exit<A, E>) => Attributes) =>
  <R>(effect: Effect.Effect<A, E, R>): Effect.Effect<A, E, R> =>
    Effect.flatMap(begin(measure), (end) => Effect.onExit(effect, (exit) => end(cameOf(exit))));
