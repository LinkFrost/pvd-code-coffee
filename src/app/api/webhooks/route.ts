import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { NextRequest } from "next/server";
import { env } from "~/env";
import {
  removeSyncedUser,
  syncClerkUser,
} from "~/server/api/routers/clerkWebhook";

export async function POST(req: NextRequest) {
  try {
    const evt = await verifyWebhook(req, {
      signingSecret: env.CLERK_SIGNING_SECRET,
    });

    if (evt.type === "user.created" || evt.type === "user.updated") {
      await syncClerkUser(evt.data, evt.type);
    } else if (evt.type === "user.deleted" && evt.data.id) {
      await removeSyncedUser(evt.data.id);
    }

    return new Response("Webhook received", { status: 200 });
  } catch (err) {
    console.log(err);
    return new Response("Error verifying webhook: " + (err as string), {
      status: 400,
    });
  }
}
