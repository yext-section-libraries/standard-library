import * as React from "react";
import { designStyle, designAttributes } from "./styles.ts";
import type { DesignProps } from "./styleSchema.ts";
import "./design.css";
import { useScopedAttributes } from "./CollectionScope.tsx";
import { semanticTags } from "./semanticTags.ts";

export type { SemanticTag } from "./semanticTags.ts";

export const semanticTagField = {
  type: "select" as const,
  label: "HTML element",
  options: semanticTags.map((value) => ({ label: value, value })),
};

export function DesignElement({
  as: Tag = "div",
  design,
  children,
  className = "",
  isEditing = false,
  elementRef,
  ...rest
}: {
  as?: React.ElementType;
  design: DesignProps;
  children?: React.ReactNode;
  className?: string;
  isEditing?: boolean;
  elementRef?: React.Ref<HTMLElement>;
} & Omit<React.HTMLAttributes<HTMLElement>, "children">) {
  const attributes = useScopedAttributes(design.attributes);
  return (
    <Tag
      ref={elementRef}
      {...designAttributes(attributes)}
      {...rest}
      className={`components sl-atom ${isEditing ? "sl-editing " : ""}${className}`}
      style={{ ...designStyle(design, isEditing), ...rest.style }}
    >
      {children}
    </Tag>
  );
}
