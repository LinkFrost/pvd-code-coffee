import type { UserJSON } from "@clerk/nextjs/server";
import { eq } from "drizzle-orm";
import { db } from "~/server/db";
import { users_table } from "~/server/db/schema";

// Called only by the verified Clerk webhook, never as a public tRPC procedure.
export const syncClerkUser = async (
  data: UserJSON,
  type: "user.created" | "user.updated",
) => {
  const where = eq(users_table.clerk_id, data.id);
  const values = {
    first_name: data.first_name,
    last_name: data.last_name,
    email_address:
      data.email_addresses.find(
        (email) => email.id === data.primary_email_address_id,
      )?.email_address ??
      data.email_addresses[0]?.email_address ??
      null,
    username: data.username,
    image_url: data.image_url,
  };
  const [existing] = await db
    .select({ id: users_table.id })
    .from(users_table)
    .where(where)
    .limit(1);
  if (!existing && type === "user.created") {
    await db.insert(users_table).values({ ...values, clerk_id: data.id });
  } else {
    await db.update(users_table).set(values).where(where);
  }
};

export const removeSyncedUser = async (id: string) => {
  await db.delete(users_table).where(eq(users_table.clerk_id, id));
};
