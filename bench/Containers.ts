/** Programs that run in containers of Docker, which are gone with their scope. */
import { Array, Effect, Record, type Stream } from "effect";
import type { PlatformError } from "effect/PlatformError";
import { ChildProcess } from "effect/process";

import * as Meter from "./Meter.ts";
import { run } from "./Processes.ts";

/** What a program in a container reads. */
export type Input = Stream.Stream<Uint8Array, PlatformError>;

const docker = (args: ReadonlyArray<string>, stdin: Input | "ignore" = "ignore") =>
  ChildProcess.make("docker", args, { stdin });

/** Docker would fetch an image by itself, but nobody could interrupt it then. */
const fetched = (image: string) =>
  run(docker(["image", "inspect", image])).pipe(Effect.catchTag("Spoiled", () => run(docker(["pull", image]))));

export const start = Effect.fn("Containers.start")(function* (
  title: string,
  {
    command,
    cores,
    environment = {},
    files = {},
    image,
    options = [],
  }: {
    readonly image: string;
    readonly cores: string;
    readonly command: ReadonlyArray<string>;
    readonly environment?: Readonly<Record<string, string>>;
    /** Files of the benchmark that the container sees at another path. */
    readonly files?: Readonly<Record<string, string>>;
    readonly options?: ReadonlyArray<string>;
  },
) {
  const name = `wsctl-bench-${title}`;
  yield* fetched(image);
  yield* Effect.acquireRelease(
    run(
      docker([
        "create",
        `--name=${name}`,
        "--network=host",
        // Each filtered system call costs time that a program without a container does not spend.
        "--security-opt=seccomp=unconfined",
        `--cpuset-cpus=${cores}`,
        ...Record.reduce(environment, Array.empty<string>(), (all, value, key) => [...all, `--env=${key}=${value}`]),
        ...Record.reduce(files, Array.empty<string>(), (all, to, from) => [...all, `--volume=${from}:${to}:ro`]),
        ...options,
        image,
        ...command,
      ]),
    ),
    () => Effect.orDie(run(docker(["rm", "--force", "--volumes", name]))),
  );
  yield* run(docker(["start", name]));
  const pid = yield* run(docker(["inspect", "--format={{.State.Pid}}", name]));
  return {
    meter: yield* Meter.ofContainer(pid),
    /** A command in the container. */
    command: (args: ReadonlyArray<string>, user = "root") => docker(["exec", `--user=${user}`, name, ...args]),
    /** A command in the container that reads something. */
    reading: (input: Input, args: ReadonlyArray<string>) => docker(["exec", "--interactive", name, ...args], input),
    /** A command in the container that goes on by itself. */
    serving: (args: ReadonlyArray<string>) => docker(["exec", "--detach", name, ...args]),
  };
});
