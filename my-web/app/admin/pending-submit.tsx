"use client";

import type { ComponentPropsWithoutRef } from "react";
import { useFormStatus } from "react-dom";
import { ActionLabel } from "./action-label";

export function PendingSubmit({ children, pendingText, disabled, ...props }: ComponentPropsWithoutRef<"button"> & { pendingText?: string }) {
  const { pending, data } = useFormStatus();
  const submitting = pending && (!props.name || data.get(props.name) === props.value);
  return <button type="submit" {...props} disabled={disabled || pending} aria-busy={submitting}>
    {pendingText ? <ActionLabel busy={submitting} pendingText={pendingText}>{children}</ActionLabel> : children}
  </button>;
}
