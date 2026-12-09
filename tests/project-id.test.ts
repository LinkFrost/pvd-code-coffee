import { expect, it } from "vitest";
import { projectIdInput } from "~/utils/projectId";

it("preserves signed BIGINT IDs and accepts legacy safe numeric inputs", () => {
  expect(projectIdInput.parse("9007199254740993")).toBe(9_007_199_254_740_993n);
  expect(projectIdInput.parse("9223372036854775807")).toBe(
    9_223_372_036_854_775_807n,
  );
  expect(projectIdInput.parse(42)).toBe(42n);
});

it.each(["9223372036854775808", "0001", "3e2", "0", -1, 2 ** 53])(
  "rejects invalid or imprecise Project ID %s",
  (id) => expect(projectIdInput.safeParse(id).success).toBe(false),
);
