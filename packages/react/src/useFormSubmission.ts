"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { FormSubmissionError, createSubmitter, type FormConnectionOptions, type FormReceipt, type FormSubmission } from "@veloquix/form";

export type UseFormSubmissionResult = {
  /**
   * Sends a submission. Resolves with the receipt, or with `undefined` when it failed (the reason is in
   * `error`); it never rejects. Sending the same submission again after a failure is safe.
   */
  submit(submission: FormSubmission): Promise<FormReceipt | undefined>;
  status: "idle" | "submitting" | "sent" | "failed";
  /** Why the last submission failed. */
  error: FormSubmissionError | undefined;
  /** What came back from the last submission that went through. */
  receipt: FormReceipt | undefined;
  /** Back to `"idle"`, for another submission. */
  reset(): void;
};

type State = Pick<UseFormSubmissionResult, "status" | "error" | "receipt">;

const idle: State = { status: "idle", error: undefined, receipt: undefined };

/**
 * Sends submissions from a form of your own. You draw the form and collect the answers; this does the
 * sending and tells you how it went.
 */
export function useFormSubmission(options: FormConnectionOptions): UseFormSubmissionResult {
  const [state, setState] = useState<State>(idle);
  const latest = useRef(options);
  useEffect(() => {
    latest.current = options;
  });
  const sender = useRef<ReturnType<typeof createSubmitter> | undefined>(undefined);
  const busy = useRef(false);

  const submit = useCallback(async (submission: FormSubmission) => {
    if (busy.current) {
      return undefined;
    }
    busy.current = true;
    // Made on first use and kept, so a retry is recognised as the same submission.
    const send = (sender.current ??= createSubmitter(() => latest.current));
    setState({ status: "submitting", error: undefined, receipt: undefined });
    try {
      const receipt = await send(submission);
      setState({ status: "sent", error: undefined, receipt });
      return receipt;
    } catch (reason) {
      const error =
        reason instanceof FormSubmissionError
          ? reason
          : new FormSubmissionError("unavailable", reason instanceof Error ? reason.message : String(reason));
      setState({ status: "failed", error, receipt: undefined });
      return undefined;
    } finally {
      busy.current = false;
    }
  }, []);

  const reset = useCallback(() => setState(idle), []);

  return { ...state, submit, reset };
}
