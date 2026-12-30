import { unstable_rethrow } from "next/navigation";

/** Postgres: undefined column, undefined table. */
const SCHEMA_ERRORS = new Set(["42703", "42P01"]);

/** An error message that is safe and useful to show. Drizzle puts the whole SQL
 * statement in its message, so failed queries get `fallback` instead. */
export function publicErrorMessage(err: unknown, fallback: string): string {
  for (let e = err; e instanceof Error; e = e.cause) {
    if (SCHEMA_ERRORS.has(String((e as { code?: unknown }).code))) {
      return "The database schema is out of date. Run `npm run db:push` for the database this app uses (see DEPLOYMENT.md).";
    }
  }
  return err instanceof Error && err.message && !err.message.startsWith("Failed query") ? err.message : fallback;
}

/** Answers an unexpected throw with a JSON error; Next's own 500 has an empty body. */
export function withJsonErrors<Args extends unknown[]>(
  fallback: string,
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (err) {
      unstable_rethrow(err);
      console.error(err);
      return Response.json({ error: publicErrorMessage(err, fallback) }, { status: 500 });
    }
  };
}
