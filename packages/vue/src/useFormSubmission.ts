import { ref, toValue, type MaybeRefOrGetter, type Ref } from "vue";

import { FormSubmissionError, createSubmitter, type FormConnectionOptions, type FormReceipt, type FormSubmission } from "@veloquix/form";

export type UseFormSubmissionResult = {
  /**
   * Sends a submission. Resolves with the receipt, or with `undefined` when it failed (the reason is in
   * `error`); it never rejects. Sending the same submission again after a failure is safe.
   */
  submit(submission: FormSubmission): Promise<FormReceipt | undefined>;
  status: Readonly<Ref<"idle" | "submitting" | "sent" | "failed">>;
  /** Why the last submission failed. */
  error: Readonly<Ref<FormSubmissionError | undefined>>;
  /** What came back from the last submission that went through. */
  receipt: Readonly<Ref<FormReceipt | undefined>>;
  /** Back to `"idle"`, for another submission. */
  reset(): void;
};

/**
 * Sends submissions from a form of your own. You draw the form and collect the answers; this does the
 * sending and tells you how it went. The options may be a plain object, a ref or a getter.
 */
export function useFormSubmission(options: MaybeRefOrGetter<FormConnectionOptions>): UseFormSubmissionResult {
  const status = ref<"idle" | "submitting" | "sent" | "failed">("idle");
  const error = ref<FormSubmissionError>();
  const receipt = ref<FormReceipt>();
  const send = createSubmitter(() => toValue(options));

  return {
    status,
    error,
    receipt,
    async submit(submission) {
      if (status.value === "submitting") {
        return undefined;
      }
      status.value = "submitting";
      error.value = undefined;
      receipt.value = undefined;
      try {
        receipt.value = await send(submission);
        status.value = "sent";
        return receipt.value;
      } catch (reason) {
        error.value =
          reason instanceof FormSubmissionError
            ? reason
            : new FormSubmissionError("unavailable", reason instanceof Error ? reason.message : String(reason));
        status.value = "failed";
        return undefined;
      }
    },
    reset() {
      status.value = "idle";
      error.value = undefined;
      receipt.value = undefined;
    },
  };
}
