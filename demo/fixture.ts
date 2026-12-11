import layout from "../src/library/layouts/chipotle/defaultLayout.json";
import metadata from "../src/library/layouts/chipotle/metadata.json";
import theme from "../src/library/layouts/chipotle/chipotle-theme.json";
import type { DemoArtifact } from "./jobs.js";

export const fixtureId = "00000000-0000-4000-8000-000000000001";
export const fixtureBrand = "Chipotle";
export const fixtureUrl = "https://www.chipotle.com/";

const names = [
  "Location navigation",
  "Restaurant information",
  "Featured menu",
  "About this restaurant",
  "Frequently asked questions",
  "Rewards program",
  "More menu options",
  "Restaurant promotions",
  "Nearby locations",
  "Order online",
];

export const fixture: DemoArtifact = {
  layout: {
    ...layout,
    root: {
      props: {
        ...layout.root.props,
        brandLayoutRunId: "cidev-chipotle-fixture",
      },
    },
    content: layout.content.map((component) =>
      component.type === "MainContent"
        ? {
            ...component,
            props: {
              ...component.props,
              content: component.props.content.map((section, index) => ({
                ...section,
                props: { ...section.props, generatedSectionName: names[index] },
              })),
            },
          }
        : component
    ),
  },
  metadata,
  theme,
};
