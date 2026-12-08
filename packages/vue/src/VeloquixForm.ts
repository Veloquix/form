import {
  defineComponent,
  h,
  inject,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  type InjectionKey,
  type Plugin,
  type PropType,
} from "vue";

import {
  createForm,
  type FormColorScheme,
  type FormField,
  type FormInstance,
  type FormOptions,
  type FormReceipt,
  type FormSubmission,
  type FormSubmissionError,
  type FormText,
  type FormTheme,
} from "@veloquix/form";

/** Where the plugin keeps the options given to `app.use`, for every `<VeloquixForm />` to start from. */
export const formDefaultsKey: InjectionKey<Partial<FormOptions>> = Symbol("veloquix-form");

const text = { type: String, default: undefined };
const fn = <T>() => ({ type: Function as PropType<T>, default: undefined });

/**
 * One prop per form option, apart from `target` (the component's own element is where the form goes) and
 * the two callbacks, which are the `success` and `error` events here.
 */
const optionProps = {
  formId: text,
  relayUrl: text,
  endpoint: text,
  credentials: { type: String as PropType<RequestCredentials>, default: undefined },
  prepareRequest: fn<NonNullable<FormOptions["prepareRequest"]>>(),
  fetch: fn<typeof globalThis.fetch>(),
  fields: { type: Array as PropType<FormField[]>, default: undefined },
  title: text,
  description: text,
  colorScheme: { type: String as PropType<FormColorScheme>, default: undefined },
  theme: { type: Object as PropType<FormTheme>, default: undefined },
  text: { type: Object as PropType<Partial<FormText>>, default: undefined },
  className: text,
} satisfies { [K in keyof Required<Omit<FormOptions, "target" | "onSuccess" | "onError">>]: unknown };

const optionNames = Object.keys(optionProps) as Array<keyof typeof optionProps>;

const component = defineComponent({
  name: "VeloquixForm",
  props: optionProps,
  emits: {
    /** A submission was recorded. */
    success: (receipt: FormReceipt, submission: FormSubmission) => Boolean(receipt && submission),
    /** A submission failed. The form has already told the visitor. */
    error: (error: FormSubmissionError) => Boolean(error),
    /** The form is on the page. */
    ready: (form: FormInstance) => Boolean(form),
  },
  setup(props, { emit, expose }) {
    const defaults = inject(formDefaultsKey, {});
    const host = ref<HTMLElement | null>(null);
    let instance: FormInstance | undefined;

    /** Props over the plugin's defaults, with every option named so one that was taken away is cleared. */
    const options = (): FormOptions => {
      const merged: Record<string, unknown> = {};
      for (const name of optionNames) {
        merged[name] = props[name] ?? defaults[name];
      }
      merged.onSuccess = (receipt: FormReceipt, submission: FormSubmission) => {
        emit("success", receipt, submission);
        defaults.onSuccess?.(receipt, submission);
      };
      merged.onError = (error: FormSubmissionError) => {
        emit("error", error);
        defaults.onError?.(error);
      };
      return merged as FormOptions;
    };

    onMounted(() => {
      if (!host.value) {
        return;
      }
      try {
        instance = createForm({ ...options(), target: host.value });
      } catch (error) {
        // A form that can't start must not take the page down with it.
        console.error(error instanceof Error ? error.message : error);
        return;
      }
      emit("ready", instance);
    });

    onBeforeUnmount(() => {
      instance?.destroy();
      instance = undefined;
    });

    // Props change the form in place; it keeps what the visitor has typed.
    watch(options, (next) => instance?.update(next), { deep: true, flush: "post" });

    expose({
      /** Empties the form and shows it again, ready for another submission. */
      reset: () => instance?.reset(),
      /** The form itself, once it is on the page. */
      instance: () => instance,
    });

    return () => h("div", { ref: host, class: "vq-form-host" });
  },
});

/** What a template ref to `<VeloquixForm />` gives you. */
export type VeloquixFormExposed = {
  reset(): void;
  instance(): FormInstance | undefined;
};

/**
 * The Veloquix form, drawn where the component stands. Every form option is a prop; `@success` and `@error`
 * say how a submission went.
 *
 * It is also the plugin: `app.use(VeloquixForm, { … })` registers `<VeloquixForm />` everywhere, with those
 * options as its defaults. Props win over them.
 *
 * It is safe to render on a server: the form is only created in the browser, after mounting.
 */
export const VeloquixForm = Object.assign(component, {
  install(app, defaults: Partial<FormOptions> = {}) {
    app.provide(formDefaultsKey, defaults);
    app.component("VeloquixForm", component);
  },
} satisfies Plugin<[defaults?: Partial<FormOptions>]>);
