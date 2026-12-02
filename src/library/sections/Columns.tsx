import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  createContainer,
  type ContainerProps,
} from "../shared/design/containers.tsx";

export const Columns: YextComponentConfig<ContainerProps> = createContainer(
  "Columns",
  {
    layout: {
      display: "grid",
      gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
      gap: "var(--space-8, 2rem)",
    },
    responsive: {
      mobile: { layout: { gridTemplateColumns: "minmax(0, 1fr)" } },
    },
  }
);

export const config: SectionConfig = {
  id: "Columns",
  displayName: "Columns",
  description:
    "Configurable columns with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Layout",
};
