import { unstable_rethrow } from "next/navigation";
import { appError, type AppError } from "@/lib/appError";

/**
 * "Could not confirm", not "not saved": the request may have reached the
 * server and only its answer got lost. Reloading helps after a deploy, when
 * the page's old action is gone. The forms put "Error: " before it.
 */
export const CONNECTION_ERROR =
  "Could not confirm this went through. Check your connection and try again. If it keeps failing, reload the page.";

/**
 * Wraps a Server Action for useActionState: when its request fails (no
 * connection, a server that is down), the form gets an error state from
 * `toState` instead of the page being replaced by error.tsx, which would drop
 * what was typed. A form that must also post without JavaScript gives the
 * server render the raw action (CreateGroupForm).
 */
export function keepFormOnFailure<S>(
  action: (prevState: S, formData: FormData) => Promise<S>,
  toState: (error: AppError, formData: FormData) => S,
): (prevState: S, formData: FormData) => Promise<S> {
  return async (prevState, formData) => {
    try {
      return await action(prevState, formData);
    } catch (error) {
      unstable_rethrow(error); // redirect() and notFound() are thrown too
      console.error("[form] the action's request failed", error);
      return toState(appError("UNEXPECTED", CONNECTION_ERROR), formData);
    }
  };
}
