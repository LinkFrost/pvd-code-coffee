import { createCallerFactory, createTRPCRouter } from "../../server/api/trpc";
import { meetupRouter } from "./routers/meetup";
import { usersRouter } from "./routers/users";
import { projectsRouter } from "./routers/projects";
import { newsRouter } from "./routers/news";
import { hackathonsRouter } from "./routers/hackathons";

/**
 * This is the primary router for your server.
 *
 * All routers added in /api/routers should be manually added here.
 */
export const appRouter = createTRPCRouter({
  meetup: meetupRouter,
  users: usersRouter,
  projects: projectsRouter,
  news: newsRouter,
  hackathons: hackathonsRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;

/**
 * Create a server-side caller for the tRPC API.
 * @example
 * const trpc = createCaller(createContext);
 * const res = await trpc.post.all();
 *       ^? Post[]
 */
export const createCaller = createCallerFactory(appRouter);
