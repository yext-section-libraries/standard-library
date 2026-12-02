import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  createContainer,
  type ContainerProps,
} from "../shared/design/containers.tsx";

export const List: YextComponentConfig<ContainerProps> = createContainer(
  "List",
  {
    as: "ul",
    layout: {
      display: "flex",
      flexDirection: "column",
      gap: "var(--space-4, 1rem)",
    },
  },
  ["ul", "ol"]
);

export const config: SectionConfig = {
  id: "List",
  displayName: "List",
  description:
    "Configurable list with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Layout",
};
