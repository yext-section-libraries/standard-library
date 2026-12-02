import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  createContainer,
  type ContainerProps,
} from "../shared/design/containers.tsx";

export const Flex: YextComponentConfig<ContainerProps> = createContainer(
  "Flex",
  {
    layout: {
      display: "flex",
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      gap: "var(--space-4, 1rem)",
    },
  }
);

export const config: SectionConfig = {
  id: "Flex",
  displayName: "Flex",
  description:
    "Configurable flex with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Layout",
};
