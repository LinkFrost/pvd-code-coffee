import { z } from "zod";

// SingleStore uses signed BIGINTs for sharded AUTO_INCREMENT IDs. Keep them
// as decimal strings at the API boundary and as bigints in database queries.
export const projectIdInput = z
  .union([
    z.string().regex(/^[1-9]\d{0,18}$/),
    z.number().int().positive().safe(),
  ])
  .transform(BigInt)
  .refine(
    (id) => id <= 9_223_372_036_854_775_807n,
    "Project ID is out of range.",
  );
