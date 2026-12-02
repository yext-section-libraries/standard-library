import * as React from "react";
import type { Slot } from "@puckeditor/core";
import type { SurfaceRole, YextComponentConfig } from "@yext/visual-editor";
import { designFields, renderDesignFields } from "./fields.tsx";
import { designStyle, designAttributes } from "./styles.ts";
import { semanticTagField, type SemanticTag } from "./DesignElement.tsx";
import { normalizeContainerTag } from "./semanticTags.ts";
import type { DesignProps } from "./styleSchema.ts";
import "./design.css";
import { useScopedAttributes } from "./CollectionScope.tsx";
import { surfaceRoles, themeSurfaceClassName } from "./theme.ts";
import {
  useBackgroundContrastAttributes,
  backgroundContrastField,
  type BackgroundContrast,
} from "./backgroundContrast.ts";

export type ContainerProps = DesignProps & {
  as: SemanticTag;
  content: Slot;
  surfaceRole?: SurfaceRole | "";
  backgroundContrast?: BackgroundContrast;
  revealWhenHiddenInEditor?: boolean;
};

/** Structural editor objects may not become children of a content container. */
export const structuralComponents = [
  "MainContent",
  "ExpandedHeader",
  "ExpandedFooter",
  "Directory",
  "Locator",
  "ListItem",
];

export function createContainer(
  label: string,
  defaults: Partial<ContainerProps>,
  allowedTags?: SemanticTag[]
): YextComponentConfig<ContainerProps> {
  return {
    label,
    fields: {
      content: {
        type: "slot",
        ...(allowedTags?.every((tag) => tag === "ul" || tag === "ol")
          ? { allow: ["ListItem"] }
          : { disallow: structuralComponents }),
        visible: false,
      },
      as: allowedTags
        ? {
            type: "select",
            label: "HTML element",
            options: allowedTags.map((value) => ({ label: value, value })),
          }
        : semanticTagField,
      surfaceRole: {
        type: "select",
        label: "Theme surface",
        generation: { required: false },
        options: [
          { label: "Inherit", value: "" },
          ...surfaceRoles.map((role) => ({ label: role, value: role })),
        ],
      },
      backgroundContrast: backgroundContrastField,
      revealWhenHiddenInEditor: {
        type: "radio",
        label: "Reveal hidden container in editor",
        generation: { required: false },
        options: [
          { label: "Yes", value: true },
          { label: "No", value: false },
        ],
      },
      ...designFields,
    },
    renderFields: renderDesignFields,
    resolveData: (data) => {
      const props = normalizeContainerTag(
        data.props,
        defaults.as ?? "div",
        allowedTags
      );
      return props === data.props ? data : { ...data, props };
    },
    inline: true,
    defaultProps: {
      as: "div",
      content: [],
      revealWhenHiddenInEditor: true,
      ...defaults,
    },
    render: ({
      content: Content,
      as = "div",
      surfaceRole,
      backgroundContrast,
      revealWhenHiddenInEditor = true,
      puck,
      ...design
    }) => {
      const attributes = useScopedAttributes(design.attributes);
      const contrastAttributes = useBackgroundContrastAttributes(
        design,
        backgroundContrast
      );
      const tag =
        allowedTags && !allowedTags.includes(as) ? allowedTags[0] : as;
      // Invoke the slot callback rather than mounting its changing function as a React type.
      // This preserves form inputs and focus while descendants are edited.
      return (
        <>
          {Content({
            as: tag,
            ref: puck.dragRef,
            className: `components sl-atom ${puck.isEditing ? "sl-editing" : ""} ${themeSurfaceClassName(design.surface?.backgroundColor, surfaceRole)}`,
            ...designAttributes(attributes),
            ...contrastAttributes,
            style: designStyle(
              design,
              puck.isEditing && revealWhenHiddenInEditor
            ),
            disallow:
              tag === "ul" || tag === "ol" ? undefined : structuralComponents,
            ...(tag === "ul" || tag === "ol" ? { allow: ["ListItem"] } : {}),
          })}
        </>
      );
    },
  };
}
