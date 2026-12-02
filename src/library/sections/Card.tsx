import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  createContainer,
  type ContainerProps,
} from "../shared/design/containers.tsx";
import { Heading } from "./Heading.tsx";
import { Paragraph } from "./Paragraph.tsx";

export const Card: YextComponentConfig<ContainerProps> = createContainer(
  "Card",
  {
    as: "article",
    surfaceRole: "page",
    content: [
      { type: "Heading", props: { ...Heading.defaultProps, as: "h3" } },
      { type: "Paragraph", props: { ...Paragraph.defaultProps } },
    ],
    layout: {
      display: "flex",
      flexDirection: "column",
      gap: "var(--space-4, 1rem)",
    },
    spacing: {
      paddingBlockStart: "var(--space-6, 1.5rem)",
      paddingBlockEnd: "var(--space-6, 1.5rem)",
      paddingInlineStart: "var(--space-6, 1.5rem)",
      paddingInlineEnd: "var(--space-6, 1.5rem)",
    },
    surface: {
      borderRadius: "var(--ve-card-border-radius)",
      borderColor: "var(--ve-color-border)",
      borderWidth: "var(--ve-card-border-width)",
      borderStyle: "solid",
    },
  }
);

export const config: SectionConfig = {
  id: "Card",
  displayName: "Card",
  description:
    "Configurable card with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Patterns",
};
