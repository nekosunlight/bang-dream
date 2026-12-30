import test from "node:test";
import assert from "node:assert/strict";
import { EFFECT_TYPES, requireEffect, resolveEffect, UnusableEffectError, type RawSkillEffect } from "../src/engine/effects.ts";

const base: RawSkillEffect = {
  kind: "LIVE", effectType: 2000, effectValue: 7000, maxEffectValue: 0, durationMs: 5000,
  conditionGroup: 0, releaseConditionGroup: 0, cumulativeConditionId: 0,
  effectLimit: 0, executeLimit: 0, executeLimitResetGroup: 0, targetIds: [],
};

test("score effects resolve to basis points and a duration", () => {
  assert.deepEqual(requireEffect(base), { type: "SCORE_BONUS", basisPoints: 7000, durationMs: 5000, perfectOrBetterOnly: false });
  assert.deepEqual(requireEffect({ ...base, effectType: 2004, effectValue: 6000, targetIds: [46, 41] }), {
    type: "SCORE_BONUS", basisPoints: 6000, durationMs: 5000, perfectOrBetterOnly: true,
  });
});

test("leader effects name the stat and keep raw targets", () => {
  const leader = { ...base, kind: "LEADER", effectValue: 4200, durationMs: null, targetIds: [4] } as const;
  const stats = (effectType: number) => {
    const effect = requireEffect({ ...leader, effectType });
    assert.ok(effect.type === "STAT_BONUS");
    assert.deepEqual([effect.basisPoints, effect.targetIds], [4200, [4]]);
    return effect.stats;
  };
  assert.deepEqual([1000, 1001, 1002, 1003].map(stats), [["performance", "technique", "visual"], ["technique"], ["visual"], ["performance"]]);
});

test("an unknown code is reported and throws; it never becomes zero", () => {
  const unknown = { ...base, effectType: 99_999 };
  assert.equal(resolveEffect(unknown).status, "UNKNOWN");
  assert.throws(() => requireEffect(unknown), (error) => error instanceof UnusableEffectError && error.status === "UNKNOWN" && error.effectType === 99_999);
});

test("known but uncalculated codes are UNSUPPORTED and throw", () => {
  for (const [effectType, definition] of EFFECT_TYPES) {
    if (definition.resolve) continue;
    assert.equal(resolveEffect({ ...base, effectType }).status, "UNSUPPORTED");
    assert.throws(() => requireEffect({ ...base, effectType }), UnusableEffectError);
  }
});

test("a condition or limit that is set, or was never read, blocks a supported code", () => {
  for (const field of ["maxEffectValue", "conditionGroup", "releaseConditionGroup", "cumulativeConditionId", "effectLimit", "executeLimit", "executeLimitResetGroup"] as const) {
    assert.match((resolveEffect({ ...base, [field]: 22 }) as { reason: string }).reason, /not evaluated yet/);
    assert.match((resolveEffect({ ...base, [field]: null }) as { reason: string }).reason, /is unknown/);
  }
});

test("a supported code is refused in the wrong skill kind, without a duration, or with unmapped targets", () => {
  assert.equal(resolveEffect({ ...base, kind: "SNAPSHOT_LIVE" }).status, "UNSUPPORTED");
  assert.equal(resolveEffect({ ...base, durationMs: null }).status, "UNSUPPORTED");
  assert.equal(resolveEffect({ ...base, targetIds: [42] }).status, "UNSUPPORTED");
  assert.equal(resolveEffect({ ...base, effectType: 2004, targetIds: [41] }).status, "UNSUPPORTED");
  assert.equal(resolveEffect({ ...base, kind: "LEADER", effectType: 1001 }).status, "UNSUPPORTED");
});
