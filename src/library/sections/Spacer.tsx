import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import { designFields, renderDesignFields } from "../shared/design/fields.tsx";
import { DesignElement } from "../shared/design/DesignElement.tsx";
import type { DesignProps } from "../shared/design/styleSchema.ts";

export const Spacer: YextComponentConfig<DesignProps> = {
  label: "Spacer",
  fields: designFields,
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: { layout: { height: "var(--space-8, 2rem)", width: "100%" } },
  render: ({ puck, ...design }) => (
    <DesignElement
      elementRef={puck.dragRef}
      design={design}
      isEditing={puck.isEditing}
      aria-hidden={puck.isEditing ? undefined : true}
      aria-label={
        design.attributes?.ariaLabel || (puck.isEditing ? "Spacer" : undefined)
      }
    />
  ),
};

export const config: SectionConfig = {
  id: "Spacer",
  displayName: "Spacer",
  description:
    "Configurable spacer with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Layout",
};
