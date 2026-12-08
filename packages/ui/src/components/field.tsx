import { Field as FieldPrimitive } from "@base-ui/react/field";
import { Input as InputPrimitive } from "@base-ui/react/input";
import CircleAlert from "lucide-react/icons/circle-alert";
import type { ComponentProps } from "react";
import { cn } from "../lib/cn";

/**
 * Field family on Base UI Field: the label, help text and error are wired to the control
 * (`aria-describedby`, `aria-invalid`) by Base UI. `invalid` on `Field` marks it invalid from
 * outside (server or form state); `FieldError` then shows its message.
 */
export function Field({ className, ...props }: FieldPrimitive.Root.Props) {
  return (
    <FieldPrimitive.Root data-slot="field" className={cn("grid gap-1.5", className)} {...props} />
  );
}

export function FieldLabel({ className, ...props }: FieldPrimitive.Label.Props) {
  return (
    <FieldPrimitive.Label
      data-slot="field-label"
      className={cn(
        "font-[560] text-foreground text-ui data-disabled:cursor-not-allowed data-disabled:opacity-60",
        className,
      )}
      {...props}
    />
  );
}

/** Help text under the control. */
export function FieldDescription({ className, ...props }: FieldPrimitive.Description.Props) {
  return (
    <FieldPrimitive.Description
      data-slot="field-description"
      className={cn("text-muted-foreground text-small", className)}
      {...props}
    />
  );
}

/** Shown while the field is invalid (`match` defaults to always, for externally set errors). */
export function FieldError({
  className,
  children,
  match = true,
  ...props
}: FieldPrimitive.Error.Props) {
  return (
    <FieldPrimitive.Error
      data-slot="field-error"
      match={match}
      className={cn("flex items-start gap-1.5 font-[520] text-danger-text text-small", className)}
      {...props}
    >
      <CircleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
      <span>{children}</span>
    </FieldPrimitive.Error>
  );
}

const control = [
  "w-full min-w-0 rounded-control border border-input bg-surface text-foreground text-ui",
  "transition-[border-color,box-shadow] duration-(--d1) ease-standard",
  "placeholder:text-muted-foreground hover:border-muted-foreground",
  "data-invalid:border-danger-text data-invalid:shadow-[0_0_0_1px_var(--danger-text)]",
  "data-disabled:cursor-not-allowed data-disabled:opacity-55 data-disabled:hover:border-input",
].join(" ");

export function Input({ className, ...props }: InputPrimitive.Props) {
  return (
    <InputPrimitive
      data-slot="input"
      className={cn(
        control,
        "h-[max(1.5rem,calc(2.5rem*var(--space)))] px-3 pointer-coarse:min-h-11",
        className,
      )}
      {...props}
    />
  );
}

export interface TextareaProps extends Omit<ComponentProps<"textarea">, "defaultValue" | "value"> {
  defaultValue?: string;
  value?: string;
}

/** A multi-line control wired into its Field like `Input`; grows with its content. */
export function Textarea({ className, rows = 3, ...props }: TextareaProps) {
  return (
    <FieldPrimitive.Control
      data-slot="textarea"
      render={<textarea rows={rows} />}
      className={cn(control, "field-sizing-content min-h-20 px-3 py-2 leading-normal", className)}
      {...(props as FieldPrimitive.Control.Props)}
    />
  );
}
