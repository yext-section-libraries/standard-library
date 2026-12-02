import type { SectionConfig, YextComponentConfig } from "@yext/visual-editor";
import {
  createContainer,
  type ContainerProps,
} from "../shared/design/containers.tsx";

export const ListItem: YextComponentConfig<ContainerProps> = createContainer(
  "List item",
  { as: "li" },
  ["li"]
);

export const config: SectionConfig = {
  id: "ListItem",
  displayName: "List item",
  description:
    "Configurable list item with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Layout",
};
