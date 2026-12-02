import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  designIconOptions,
  designIcons as icons,
} from "../shared/design/icons.ts";
import { designFields, renderDesignFields } from "../shared/design/fields.tsx";
import { DesignElement } from "../shared/design/DesignElement.tsx";
import type { DesignProps } from "../shared/design/styleSchema.ts";

export type IconProps = DesignProps & {
  icon: keyof typeof icons;
  decorative: boolean;
};

export const Icon: YextComponentConfig<IconProps> = {
  label: "Icon",
  fields: {
    icon: {
      type: "select",
      label: "Icon",
      options: designIconOptions,
    },
    decorative: {
      type: "radio",
      label: "Icon purpose",
      options: [
        { label: "Decorative", value: true },
        { label: "Meaningful (set an accessible name)", value: false },
      ],
    },
    ...designFields,
  },
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    icon: "CheckCircle",
    decorative: true,
    layout: { width: "1.5rem", height: "1.5rem", display: "inline-flex" },
    typography: { color: "var(--ve-color-primary-solid)" },
  },
  render: ({ icon, decorative, puck, ...design }) => {
    const Icon = icons[icon] ?? icons.CheckCircle;
    return (
      <DesignElement
        elementRef={puck.dragRef}
        as="span"
        design={design}
        isEditing={puck.isEditing}
        aria-hidden={decorative && !puck.isEditing ? true : undefined}
        aria-label={
          design.attributes?.ariaLabel ||
          (puck.isEditing ? `${icon} icon` : undefined)
        }
        role={decorative ? undefined : "img"}
      >
        <Icon width="100%" height="100%" aria-hidden="true" focusable="false" />
      </DesignElement>
    );
  },
};

export const config: SectionConfig = {
  id: "Icon",
  displayName: "Icon",
  description:
    "Configurable icon with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Content",
};
