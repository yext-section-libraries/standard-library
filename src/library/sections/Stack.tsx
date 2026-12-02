import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  createContainer,
  type ContainerProps,
} from "../shared/design/containers.tsx";

export const Stack: YextComponentConfig<ContainerProps> = createContainer(
  "Stack",
  {
    layout: {
      display: "flex",
      flexDirection: "column",
      gap: "var(--space-6, 1.5rem)",
    },
  }
);

export const config: SectionConfig = {
  id: "Stack",
  displayName: "Stack",
  description:
    "Configurable stack with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Layout",
};
