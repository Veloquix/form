"use client";

import { createElement, forwardRef, useEffect, useImperativeHandle, useRef, type CSSProperties } from "react";

import { createForm, type FormInstance, type FormOptions } from "@veloquix/form";

export type VeloquixFormProps = Omit<FormOptions, "target"> & {
  /** Styles for the element the form is drawn in. */
  style?: CSSProperties;
  /** Called with the form once it is on the page. */
  onReady?: (form: FormInstance) => void;
};

/** What a ref to `<VeloquixForm />` gives you. */
export type VeloquixFormHandle = {
  /** Empties the form and shows it again, ready for another submission. */
  reset(): void;
  /** The form itself, once it is on the page. */
  readonly instance: FormInstance | undefined;
};

function optionsFrom(props: VeloquixFormProps): Partial<FormOptions> & Record<string, unknown> {
  const { style, onReady, ...options } = props;
  void style;
  void onReady;
  return { ...options };
}

/**
 * The Veloquix form, drawn where the component stands. Every form option is a prop, and props can change
 * freely: the form is updated in place and keeps what the visitor has typed.
 *
 * It is safe to render on a server: the form is only created in the browser, after mounting.
 */
export const VeloquixForm = forwardRef<VeloquixFormHandle, VeloquixFormProps>(function VeloquixForm(props, ref) {
  const host = useRef<HTMLDivElement | null>(null);
  const instance = useRef<FormInstance | undefined>(undefined);
  const latest = useRef(props);
  const applied = useRef<string[]>([]);

  // The effects below read props through this, so they see the newest without re-running for each one.
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const current = latest.current;
    if (!host.current) {
      return undefined;
    }
    const options = optionsFrom(current);
    applied.current = Object.keys(options);
    let created: FormInstance;
    try {
      created = createForm({ ...(options as FormOptions), target: host.current });
    } catch (error) {
      // A form that can't start must not take the page down with it.
      console.error(error instanceof Error ? error.message : error);
      return undefined;
    }
    instance.current = created;
    current.onReady?.(created);
    return () => {
      instance.current = undefined;
      created.destroy();
    };
  }, []);

  // After every render, hand the form the options as they are now. It acts only on what changed.
  useEffect(() => {
    const changes = optionsFrom(props);
    // An option that was there last time and is gone now is taken away, not left as it was.
    for (const key of applied.current) {
      if (!(key in changes)) {
        changes[key] = undefined;
      }
    }
    applied.current = Object.keys(changes);
    instance.current?.update(changes);
  });

  useImperativeHandle(
    ref,
    () => ({
      reset: () => instance.current?.reset(),
      get instance() {
        return instance.current;
      },
    }),
    [],
  );

  return createElement("div", { ref: host, className: "vq-form-host", style: props.style });
});
