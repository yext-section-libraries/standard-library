import * as React from "react";
import { VisualEditorProvider } from "./TestVisualEditorProvider.tsx";
import { describe, it, expect } from "vitest";
import { axe, ComponentTest, transformTests } from "./componentTests.setup.ts";
import {
  fireEvent,
  render as reactRender,
  screen,
} from "@testing-library/react";
import { migrate, MainContent, migrationRegistry } from "@yext/visual-editor";
import { YextAutoField } from "@yext/visual-editor/section-library-support";
import { Render, Config } from "@puckeditor/core";
import { page } from "@vitest/browser/context";
import { StaticMapSection } from "../library/sections/StaticMapSection.tsx";

const tests: ComponentTest[] = [
  {
    name: "default props with no coordinate",
    document: { _env: { YEXT_MAPBOX_API_KEY: "fixture-static-map-api-key" } },
    props: { ...StaticMapSection.defaultProps },
    version: migrationRegistry.length,
  },
  {
    name: "default props with coordinate - no api key",
    document: {
      yextDisplayCoordinate: {
        latitude: 38.895546,
        longitude: -77.069915,
      },
    },
    props: { ...StaticMapSection.defaultProps },
    version: migrationRegistry.length,
  },
  {
    name: "default props with coordinate - with env api key",
    document: {
      _env: { YEXT_MAPBOX_API_KEY: "fixture-static-map-api-key" },
      yextDisplayCoordinate: {
        latitude: 38.895546,
        longitude: -77.069915,
      },
    },
    props: { ...StaticMapSection.defaultProps },
    version: migrationRegistry.length,
  },
  {
    name: "version 10 props with no coordinate",
    document: { _env: { YEXT_MAPBOX_API_KEY: "fixture-static-map-api-key" } },
    props: { liveVisibility: true },
    version: 10,
  },
  {
    name: "version 10 props with coordinate - no api key",
    document: {
      yextDisplayCoordinate: {
        latitude: 38.895546,
        longitude: -77.069915,
      },
    },
    props: { liveVisibility: true },
    version: 10,
  },
  {
    name: "version 10 props with coordinate - with env api key",
    document: {
      _env: { YEXT_MAPBOX_API_KEY: "fixture-static-map-api-key" },
      yextDisplayCoordinate: {
        latitude: 38.895546,
        longitude: -77.069915,
      },
    },
    props: {
      liveVisibility: true,
      styles: {
        backgroundColor: {
          bgColor: "bg-palette-primary-dark",
          textColor: "text-white",
        },
      },
    },
    version: 10,
  },
];

describe("StaticMapSection", async () => {
  const puckConfig: Config = {
    components: { StaticMapSection, MainContent },
    root: {
      render: ({ children }: { children: React.ReactNode }) => {
        return <>{children}</>;
      },
    },
  };
  it.each(transformTests(tests))(
    "$viewport.name $name",
    async ({ document, props, interactions, version }) => {
      const data = migrate(
        puckConfig,
        {
          root: {
            props: {
              version,
            },
          },
          content: [
            {
              type: "StaticMapSection",
              props: props,
            },
          ],
        },
        document,
        migrationRegistry
      );

      const { container } = reactRender(
        <VisualEditorProvider templateProps={{ document }}>
          <Render config={puckConfig} data={data} />
        </VisualEditorProvider>
      );

      const results = await axe(container);
      expect(results).toHaveNoViolations();

      if (interactions) {
        await interactions(page);
        const results = await axe(container);
        expect(results).toHaveNoViolations();
      }
    }
  );

  it.each([
    {
      name: "keeps the original height for saved layouts without sizing props",
      styles: { mapStyle: "streets-v12" },
      viewport: { width: 1440, height: 704 },
      expectedHeight: 300,
    },
    {
      name: "uses the custom maximum on desktop with the theme's section spacing",
      styles: { mapStyle: "streets-v12", fillContainer: false, height: 500 },
      viewport: { width: 1440, height: 704 },
      expectedHeight: 500,
    },
    {
      name: "fills a 704px iframe automatically at desktop width",
      styles: { mapStyle: "streets-v12", fillContainer: true },
      viewport: { width: 1440, height: 704 },
      expectedHeight: 704,
    },
    {
      name: "limits automatic sizing in a tall mobile iframe",
      styles: { mapStyle: "streets-v12", fillContainer: true },
      viewport: { width: 375, height: 420 },
      expectedHeight: 375,
    },
    {
      name: "shrinks below the maximum height on tablets",
      styles: { mapStyle: "streets-v12", fillContainer: true, height: 704 },
      viewport: { width: 768, height: 704 },
      expectedHeight: 432,
    },
    {
      name: "shrinks below the maximum height on mobile",
      styles: { mapStyle: "streets-v12", fillContainer: true, height: 704 },
      viewport: { width: 375, height: 420 },
      expectedHeight: 300,
    },
    {
      name: "uses the automatic height when the numeric input is cleared",
      styles: { mapStyle: "streets-v12", height: 0 },
      viewport: { width: 1440, height: 704 },
      expectedHeight: 300,
    },
  ])("$name", async ({ styles, viewport, expectedHeight }) => {
    await page.viewport(viewport.width, viewport.height);
    const { container } = reactRender(
      <VisualEditorProvider
        templateProps={{
          document: {
            _env: { YEXT_MAPBOX_API_KEY: "fixture-static-map-api-key" },
            yextDisplayCoordinate: {
              latitude: 38.895546,
              longitude: -77.069915,
            },
          },
        }}
      >
        <Render
          config={puckConfig}
          data={{
            root: {},
            content: [
              {
                type: "StaticMapSection",
                props: { id: "static-map", liveVisibility: true, styles },
              },
            ],
          }}
        />
      </VisualEditorProvider>
    );

    const map = container.querySelector("picture")!.parentElement!;
    expect(map.getBoundingClientRect().height).toBe(expectedHeight);
    if (styles.fillContainer) {
      expect(map.getBoundingClientRect().width).toBe(viewport.width);
      expect(container.getBoundingClientRect().height).toBe(expectedHeight);
    } else {
      expect(map.getBoundingClientRect().width).toBeLessThan(viewport.width);
      expect(container.getBoundingClientRect().height).toBeGreaterThan(
        expectedHeight
      );
    }
  });

  it("clears a saved maximum height when the editor selects Automatic", () => {
    const stylesField = StaticMapSection.fields?.styles;
    if (stylesField?.type !== "object") {
      throw new Error("Expected the Static Map styles field to be an object");
    }
    const heightField = stylesField.objectFields.height!;
    const HeightEditor = () => {
      const [height, setHeight] = React.useState<number | undefined>(704);
      return (
        <YextAutoField
          field={heightField}
          value={height}
          onChange={setHeight}
        />
      );
    };
    reactRender(
      <VisualEditorProvider templateProps={{ document: {} }}>
        <HeightEditor />
      </VisualEditorProvider>
    );

    expect(screen.getByRole("spinbutton")).toHaveValue(704);
    fireEvent.click(screen.getByRole("combobox"));
    fireEvent.click(screen.getByText("Automatic"));
    expect(screen.getByRole("combobox")).toHaveTextContent("Automatic");
    expect(screen.queryByRole("spinbutton")).not.toBeInTheDocument();
  });

  it("migrates version 77 by removing the legacy data prop", async () => {
    const data = migrate(
      puckConfig,
      {
        root: {
          props: {
            version: 77,
          },
        },
        content: [
          {
            type: "StaticMapSection",
            props: {
              id: "static-map-section",
              liveVisibility: true,
              data: {
                apiKey: "fixture-static-map-api-key",
              },
              styles: {
                backgroundColor: {
                  selectedColor: "white",
                  contrastingColor: "black",
                },
                mapStyle: "streets-v12",
              },
            },
          },
        ],
      },
      {
        _env: { YEXT_MAPBOX_API_KEY: "fixture-static-map-api-key" },
        yextDisplayCoordinate: {
          latitude: 38.895546,
          longitude: -77.069915,
        },
      },
      migrationRegistry
    );

    expect(data.content[0]).toEqual({
      type: "StaticMapSection",
      props: {
        id: "static-map-section",
        liveVisibility: true,
        styles: {
          backgroundColor: {
            selectedColor: "white",
            contrastingColor: "black",
          },
          mapStyle: "streets-v12",
        },
      },
    });
  });
});
