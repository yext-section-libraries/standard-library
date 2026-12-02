import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import { designFields, renderDesignFields } from "../shared/design/fields.tsx";
import { DesignElement } from "../shared/design/DesignElement.tsx";
import type { DesignProps } from "../shared/design/styleSchema.ts";

export const Divider: YextComponentConfig<DesignProps> = {
  label: "Divider",
  fields: designFields,
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    layout: { width: "100%" },
    spacing: { marginBlockStart: "0", marginBlockEnd: "0" },
    surface: {
      borderWidth: "1px 0 0",
      borderStyle: "solid",
      borderColor: "var(--ve-color-border)",
    },
  },
  render: ({ puck, ...design }) => (
    <DesignElement
      elementRef={puck.dragRef}
      as="hr"
      aria-label={
        design.attributes?.ariaLabel || (puck.isEditing ? "Divider" : undefined)
      }
      design={design}
      isEditing={puck.isEditing}
    />
  ),
};

export const config: SectionConfig = {
  id: "Divider",
  displayName: "Divider",
  description:
    "Configurable divider with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Content",
};
