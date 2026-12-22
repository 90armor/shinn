"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Button, buttonClassName } from "@/components/Button";
import { Input } from "@/components/Input";
import { keepFormOnFailure } from "@/components/keepFormOnFailure";
import { SegmentedControl } from "@/components/SegmentedControl";
import { useShowError } from "@/components/useShowError";
import { CURRENCY_CODES } from "@/lib/currency";
import { GROUP_NAME_MAX_LENGTH } from "@/lib/limits";
import { createGroupAction } from "./actions";
import { MemberChipsInput } from "./MemberChipsInput";
import {
  fieldError,
  formError,
  initialCreateGroupFormState,
  readCreateGroupForm,
  toCreateGroupFormState,
} from "./formState";

const currencyOptions = CURRENCY_CODES.map((code) => ({
  value: code,
  label: code,
}));

const createGroupInBrowser = keepFormOnFailure(
  createGroupAction,
  (error, formData) =>
    toCreateGroupFormState(error, readCreateGroupForm(formData)),
);

export function CreateGroupForm() {
  // The server render needs the raw Server Action: only that gives the HTML a
  // form POST that works before or without JavaScript. The browser gets the
  // wrapped one. See docs/decisions/forms-and-pages.md, "Create group kept
  // when the request fails".
  const [state, formAction, pending] = useActionState(
    typeof window === "undefined" ? createGroupAction : createGroupInBrowser,
    initialCreateGroupFormState,
  );
  const formRef = useShowError(state);
  const topError = formError(state);
  // The state whose name was changed since: its name error is out of date. A
  // finished submit makes a new state, so a new error shows.
  const [nameEditedOn, setNameEditedOn] = useState<typeof state | null>(null);

  // React resets uncontrolled fields after an action; the default* props come
  // from state.values, so the reset restores what the user submitted. The
  // member chips are React state, so they stay as they were.
  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-7">
      {topError && (
        <p
          role="alert"
          className="rounded-md bg-danger-subtle px-3 py-2 text-sm font-medium text-danger"
        >
          Error: {topError}
        </p>
      )}
      <div className="border-t border-border">
        <Input
          layout="row"
          label="Group name"
          name="name"
          autoComplete="off"
          placeholder="Enter a group name"
          hint={`Up to ${GROUP_NAME_MAX_LENGTH} characters`}
          defaultValue={state.values.name}
          onChange={() => setNameEditedOn(state)}
          error={state === nameEditedOn ? undefined : fieldError(state, "name")}
        />
        <SegmentedControl
          layout="row"
          size="small"
          label="Currency"
          name="currency"
          options={currencyOptions}
          defaultValue={state.values.currency}
          hint="Can't change later"
          error={fieldError(state, "currency")}
        />
        <MemberChipsInput
          label="Who's in it?"
          name="members"
          // Read only on mount (useState), so a hydrated form keeps its live
          // chips; a submit sent before hydration gets them back from state.
          defaultValue={state.values.members
            .map((member) => member.trim())
            .filter(Boolean)}
          hint="You can add more later."
          error={fieldError(state, "members")}
        />
      </div>
      <div className="flex flex-wrap justify-end gap-2 *:grow sm:*:grow-0">
        <Link href="/" className={buttonClassName({ variant: "secondary" })}>
          Cancel
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Creating…" : "Create group"}
        </Button>
      </div>
    </form>
  );
}
