import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  createContainer,
  type ContainerProps,
} from "../shared/design/containers.tsx";

const boxConfig = createContainer("Box", {});

// Disable this guidance to restore the planner's prior replacement behavior.
const suggestBoxSectionReplacement = true;

export const Box: YextComponentConfig<ContainerProps> = {
  ...boxConfig,
  ...(suggestBoxSectionReplacement &&
    boxConfig.fields && {
      fields: {
        ...boxConfig.fields,
        as: {
          ...boxConfig.fields.as,
          generation: {
            instructions:
              "For a replacement of a site header or footer, set the landmark tag on the outer Box only. Use div or nav for interior layout containers.",
          },
        },
        content: {
          ...boxConfig.fields.content,
          generation: {
            instructions:
              "For a section replacement, build one content tree. Use responsive layout overrides on the same containers for desktop and mobile. Include display and direction when setting layout on Flex or Stack. Preserve each original group, its order and content exactly once unless the task requests a change. Put a secondary footer row after the primary columns within the outer Box.",
          },
        },
      },
      layoutGenerationMetadata: {
        ...boxConfig.layoutGenerationMetadata,
        instructions: [
          "Use an in-place edit when the selected section's fields and slots support the requested result.",
          "When a requested layout cannot be built through the selected section's fields and slots, plan a Box replacement before returning a limitation if the original is removable, its collection permits Box, and the replacement can preserve authored content and behavior. A layout request can use this fallback unless the user asks to keep the original section type. For example, in ExpandedFooter, moving app badges or social icons under a link within a navigation column requires replacement because the badges and icons are fixed side slots.",
          "Use one existing-section task: insert Box anchored beside the original, then remove the original in the same task. Tell the user you plan to convert the section to an editable layout.",
          "Specify the actual tree in the task instructions: the root landmark tag, each original content group and its order, the requested destination of moved content, and the responsive changes. Require a single responsive tree. Record the visual constraints that must survive the swap, including column widths and alignment, the typography of each group, and whether badges and icons share a row. Preserve unrelated styling, visible content, original locale overrides, bindings and behavior.",
          "For a footer with two navigation columns, specify one outer Box as footer and one Columns as div with exactly two Stack children. Keep each original navigation group in its own Stack. Place badges or social links directly after the named link within that same Stack. Keep the secondary footer after Columns as a sibling within Box. Carry over the existing footer inset and surface styling. Use responsive overrides on Columns to stack at smaller widths.",
          "Include only the needed descendant types. Prefer FooterUtilityImagesSlot and FooterSocialLinksSlot inside the new layout when permitted to preserve linked images and accessible branded icons. Use active navigation groups only and preserve each destination, link behavior and heading. Do not duplicate the layout or promote the secondary row or moved content to an extra column.",
          "If permissions or content preservation prevent the replacement, keep the original and explain the limitation.",
        ].join(" "),
      },
    }),
};

export const config: SectionConfig = {
  id: "Box",
  displayName: "Box",
  description:
    "Configurable box with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Layout",
};
