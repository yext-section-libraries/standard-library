import {
  backgroundColors,
  ThemeColor,
  msg,
  YextComponentConfig,
  YextFields,
  SectionConfig,
} from "@yext/visual-editor";
import { PageSection } from "../shared/sectionSupport/atoms/pageSection.tsx";
import { VisibilityWrapper } from "../shared/sectionSupport/atoms/visibilityWrapper.tsx";
import { MapboxStaticMapComponent, mapStyleField } from "./MapboxStaticMap.tsx";
import { PuckComponent } from "@puckeditor/core";
import { ComponentErrorBoundary } from "@yext/visual-editor/section-library-support";
import { useEffect, useState } from "react";

const DEFAULT_MAP_HEIGHT = 300;

export interface StaticMapStyles {
  /**
   * The background color of the section.
   * @defaultValue Background Color 1
   */
  backgroundColor?: ThemeColor;

  /**
   * The style of the map to be displayed.
   * @defaultValue Default (streets-v12)
   */
  mapStyle: string;

  /** Optional maximum map height in pixels. */
  height?: number;

  /** Removes section spacing and allows automatic sizing to an iframe. */
  fillContainer?: boolean;
}

export interface StaticMapSectionProps {
  /**
   * If 'true', the component is visible on the live page; if 'false', it's hidden.
   * @defaultValue true
   */
  liveVisibility: boolean;

  /**
   * This object contains properties for customizing the component's appearance.
   * @propCategory Styles Props
   */
  styles: StaticMapStyles;
}

const staticMapSectionFields: YextFields<StaticMapSectionProps> = {
  liveVisibility: {
    label: msg("fields.visibleOnLivePage", "Visible on Live Page"),
    type: "radio",
    options: [
      { label: msg("fields.options.show", "Show"), value: true },
      { label: msg("fields.options.hide", "Hide"), value: false },
    ],
  },
  styles: {
    type: "object",
    label: msg("fields.styles", "Styles"),
    objectFields: {
      backgroundColor: {
        generation: { required: false },
        type: "basicSelector",
        label: msg("fields.backgroundColor", "Background Color"),
        options: "BACKGROUND_COLOR",
      },
      mapStyle: mapStyleField,
      height: {
        generation: { required: false },
        type: "optional",
        label: msg("fields.mapHeight", "Maximum Map Height (px)"),
        defaultCustomValue: DEFAULT_MAP_HEIGHT,
        field: { type: "number", min: 0, step: 1 },
      },
      fillContainer: {
        generation: { required: false },
        type: "radio",
        label: msg("fields.options.fillContainer", "Fill Container"),
        options: [
          { label: msg("fields.options.yes", "Yes"), value: true },
          { label: msg("fields.options.no", "No"), value: false },
        ],
      },
    },
  },
};

const StaticMapSectionWrapper: PuckComponent<StaticMapSectionProps> = ({
  styles,
  puck,
  id,
}) => {
  const { fillContainer, height = 0 } = styles ?? {};
  const [isEmbedded, setIsEmbedded] = useState(false);
  useEffect(() => setIsEmbedded(window.parent !== window), []);
  const fillIframe = fillContainer && !puck.isEditing && isEmbedded;

  const heightLimits = ["100cqw"];
  if (fillIframe) {
    heightLimits.push("100dvh");
  }
  if (height > 0) {
    // Larger maps scale with the 16:9 desktop and tablet images as the section narrows.
    heightLimits.push(`${height}px`, `max(${DEFAULT_MAP_HEIGHT}px, 56.25cqw)`);
  } else if (!fillIframe) {
    heightLimits.push(`${DEFAULT_MAP_HEIGHT}px`);
  }

  return (
    <PageSection
      background={styles?.backgroundColor}
      className="flex items-center"
      style={{ containerType: "inline-size" }}
      verticalPadding={fillContainer ? "none" : undefined}
      maxWidth={fillContainer ? "fullWidth" : undefined}
      outerClassName={fillContainer ? "px-0 md:px-0" : undefined}
    >
      <MapboxStaticMapComponent
        coordinate={{
          field: "yextDisplayCoordinate",
          constantValue: {
            latitude: 0,
            longitude: 0,
          },
        }}
        mapStyle={styles?.mapStyle}
        height={`min(${heightLimits.join(", ")})`}
        puck={puck}
        id={id}
      />
    </PageSection>
  );
};

export const StaticMapSection: YextComponentConfig<StaticMapSectionProps> = {
  label: msg("components.staticMap", "Static Map"),
  fields: staticMapSectionFields,
  defaultProps: {
    liveVisibility: true,
    styles: {
      backgroundColor: backgroundColors.background1.value,
      mapStyle: "streets-v12",
      fillContainer: false,
    },
  },
  render: (props) => (
    <ComponentErrorBoundary
      isEditing={props.puck.isEditing}
      resetKeys={[props]}
    >
      <VisibilityWrapper
        liveVisibility={props.liveVisibility}
        isEditing={props.puck.isEditing}
      >
        <StaticMapSectionWrapper {...props} />
      </VisibilityWrapper>
    </ComponentErrorBoundary>
  ),
};

export const config: SectionConfig = {
  id: "StaticMapSection",
  displayName: "Static Map",
  description:
    "Displays a non-interactive map image of a business's location. It uses the entity's address or coordinates to generate the map.",
  pageSetTypes: ["ENTITY"],
  category: "Page Sections",
};
