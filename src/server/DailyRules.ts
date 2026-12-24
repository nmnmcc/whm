/** The tasks of the daily work as the operator has set them up, and switching one off and on again. */
import { Array, Effect, HashMap, Option, Struct } from "effect";

import { conditionOf, type DailyPlan, offOf, type SwitchableTask } from "#domain/DailyRules";
import { DailyTask, isLimited } from "#domain/DailyWork";
import { Refused } from "#domain/Errors";
import type { Settings as Rules } from "#domain/Settings";

import * as Backups from "./Backups.ts";
import * as Daily from "./Daily.ts";
import * as DailyHistory from "./DailyHistory.ts";
import { Office } from "./Operation.ts";
import * as Settings from "./Settings.ts";

/** Each task: when it does something, for how much it will the next time, and how it went the last time. */
export const plan = Effect.gen(function* () {
  const { settings } = yield* Office;
  const { target } = yield* Backups.view;
  const { nextAt, of: lastOf } = yield* DailyHistory.lastly;
  const all = Array.map(DailyTask.literals, (task) => ({
    task,
    // Where backups go is no rule, but without a place there are none.
    condition: task === "backup" && target === null ? null : conditionOf[task](settings),
  }));
  const active = Array.map(
    Array.filter(all, ({ condition }) => condition !== null),
    Struct.get("task"),
  );
  const counted = yield* Daily.counted(Array.filter(active, Daily.isCountable));
  return {
    nextAt,
    tasks: Array.map(all, ({ condition, task }) => ({
      task,
      condition,
      next: Option.getOrNull(HashMap.get(counted, task)),
      limit: isLimited(task) ? settings.taskLimits[task] : null,
      last: Option.getOrNull(lastOf(task)),
    })),
  } satisfies DailyPlan;
}).pipe(Effect.withSpan("DailyRules.plan"));

/** Switches a task off, or on again by the rule that it had the last time. */
export const turn = Effect.fn("DailyRules.turn")(function* (task: SwitchableTask, isOn: boolean) {
  const { settings } = yield* Office;
  const isOnBy = (rules: Rules) => conditionOf[task](rules) !== null;
  if (isOn === isOnBy(settings)) return;
  if (!isOn) {
    yield* Settings.save(offOf[task]);
    return;
  }
  const before = yield* Settings.lastWith(isOnBy);
  const rules = yield* Effect.fromOption(before).pipe(
    Effect.mapError(() => new Refused({ rule: "task_without_rule" })),
  );
  yield* Settings.save(Struct.pick(rules, Struct.keys(offOf[task])));
});
