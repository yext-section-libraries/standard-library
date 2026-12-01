import { withDesign } from "../shared/design/withDesign.tsx";
import { gridAtomPermissions } from "../shared/gridAtomPermissions.ts";
import type { CSSProperties } from "react";
import { useTranslation } from "react-i18next";
import { Coordinate } from "@yext/pages-components";
import {
  EntityField,
  resolveComponentData,
  useDocument,
  YextEntityField,
  type BasicSelectorField,
  msg,
  pt,
  themeManagerCn,
  YextComponentConfig,
  YextFields,
  SectionConfig,
} from "@yext/visual-editor";
import { Body } from "../shared/sectionSupport/atoms/body.tsx";
import { PuckComponent } from "@puckeditor/core";
import mapboxLogo from "../assets/mapbox-logo-black.svg";
import { Map } from "lucide-react";
import {
  useThemeValue,
  getThemeColorHexValue,
  MsgString,
} from "@yext/visual-editor/section-library-support";

export type MapboxStaticProps = {
  coordinate: YextEntityField<Coordinate>;
  mapStyle: string;
  height?: string;
  zoom?: number;
};

export const mapboxStaticMapStyleOptions: {
  value: string;
  label: MsgString;
}[] = [
  { value: "streets-v12", label: msg("fields.options.default", "Default") },
  {
    value: "satellite-streets-v12",
    label: msg("fields.options.satellite", "Satellite"),
  },
  { value: "light-v11", label: msg("fields.options.light", "Light") },
  { value: "dark-v11", label: msg("fields.options.dark", "Dark") },
  {
    value: "navigation-day-v1",
    label: msg("fields.options.navigationDay", "Navigation (Day)"),
  },
  {
    value: "navigation-night-v1",
    label: msg("fields.options.navigationNight", "Navigation (Night)"),
  },
];

export const mapStyleField: BasicSelectorField = {
  label: msg("fields.mapStyle", "Map Style"),
  type: "basicSelector",
  options: mapboxStaticMapStyleOptions,
};

const mapboxFields: YextFields<MapboxStaticProps> = {
  coordinate: {
    type: "entityField",
    label: msg("fields.coordinates", "Coordinates"),
    filter: { types: ["type.coordinate"] },
    generation: {
      instructions:
        'For a map of the current entity, set field to "yextDisplayCoordinate" and constantValueEnabled to false. Use another field only if the page stream lists it as type.coordinate. The entity type "location" and address fields are invalid coordinate bindings. Use constantValueEnabled: true only for an explicitly requested fixed map with known latitude and longitude.',
    },
  },
  mapStyle: mapStyleField,
};

export const MapboxStaticMapComponent: PuckComponent<
  MapboxStaticProps & { fillContainer?: boolean }
> = ({
  coordinate: coordinateField,
  height = "300px",
  fillContainer = false,
  zoom = 14,
  mapStyle = "light-v11",
  puck,
}) => {
  const { t, i18n } = useTranslation();
  const streamDocument = useDocument<any>();
  const primary = useThemeValue("--ve-color-primary", streamDocument);
  const pinHex =
    (primary ? getThemeColorHexValue(`[${primary}]`) : undefined)?.replace(
      "#",
      ""
    ) ?? "000000";

  const coordinate = resolveComponentData<Coordinate>(
    coordinateField,
    i18n.language,
    streamDocument
  );

  // If we are in the layout editor, use the non-URL-restricted Mapbox API key
  const iframe =
    typeof document === "undefined"
      ? undefined
      : (document.getElementById("preview-frame") as HTMLIFrameElement);
  let mapboxApiKey = streamDocument._env?.YEXT_MAPBOX_API_KEY;
  if (
    iframe?.contentDocument &&
    streamDocument._env?.YEXT_EDIT_LAYOUT_MODE_MAPBOX_API_KEY
  ) {
    mapboxApiKey = streamDocument._env.YEXT_EDIT_LAYOUT_MODE_MAPBOX_API_KEY;
  }

  // A composed map fills its authored box. Size containment supplies the
  // fallback for auto-height boxes without letting the image size the box.
  const frameStyle: CSSProperties = fillContainer
    ? { height: "100%", contain: "size", containIntrinsicHeight: height }
    : { height };

  // Show empty state in editor mode when API key is missing
  if (!mapboxApiKey) {
    if (puck?.isEditing) {
      return (
        <div
          className={themeManagerCn(
            "relative w-full overflow-hidden bg-gray-100 rounded-lg border border-gray-200 flex flex-col items-center justify-center py-8 gap-2.5"
          )}
          style={frameStyle}
        >
          <Map className="w-12 h-12 text-gray-400" />
          <div className="flex flex-col items-center gap-0">
            <Body typographyRole="body" className="text-gray-500 font-medium">
              {pt(
                "staticMapEmptyStateSectionHidden",
                "Section hidden for all locations"
              )}
            </Body>
            <Body typographyRole="body" className="text-gray-500 font-normal">
              {pt(
                "staticMapEmptyStateMissingApiKey",
                "Failed to load YEXT_MAPBOX_API_KEY. Please check your site's advanced configuration."
              )}
            </Body>
          </div>
        </div>
      );
    }
    console.warn("YEXT_MAPBOX_API_KEY is required for MapboxStaticMap");
    return <></>;
  }

  if (!coordinate) {
    console.warn(`${coordinateField.field} is not present in the stream`);
    return <></>;
  }

  const marker = `pin-l+${pinHex}(${coordinate.longitude},${coordinate.latitude})`;

  const staticImageSizes = {
    large: "1280x720",
    medium: "960x540",
    small: "412x412",
  } as const;

  type StaticImageSize = keyof typeof staticImageSizes;

  const getMapboxStaticImageUrl = (size: StaticImageSize) => {
    return `https://api.mapbox.com/styles/v1/mapbox/${mapStyle}/static/${marker}/${coordinate.longitude},${coordinate.latitude},${zoom}/${staticImageSizes[size]}?access_token=${mapboxApiKey}&logo=false&attribution=false`;
  };

  return (
    <EntityField
      displayName={pt("coordinate", "Coordinate")}
      fieldId={coordinateField.field}
      constantValueEnabled={coordinateField.constantValueEnabled}
      className="w-full"
      fullHeight={fillContainer}
    >
      <div className="relative w-full overflow-hidden" style={frameStyle}>
        <picture className="absolute inset-0 block">
          <source
            media="(max-width: 412px)"
            srcSet={getMapboxStaticImageUrl("small")}
          />
          <source
            media="(max-width: 960px)"
            srcSet={getMapboxStaticImageUrl("medium")}
          />
          <img
            loading="lazy"
            src={getMapboxStaticImageUrl("large")}
            className="components h-full w-full object-cover"
            alt={t("map", "Map")}
          />
        </picture>
        {/* Mapbox requires attribution when using their static maps, https://docs.mapbox.com/help/dive-deeper/attribution/#static--print */}
        {/* i18next-instrument-ignore: Mapbox and OpenStreetMap are proper names. */}
        <span className="absolute bottom-0 right-0 bg-gray-400/50 text-[8px] text-black">
          © <a href="https://www.mapbox.com/about/maps">Mapbox</a>©{" "}
          <a href="http://www.openstreetmap.org/copyright">OpenStreetMap</a>
        </span>
        <span className="absolute bottom-0 left-0">
          <a href="https://www.mapbox.com/">
            {/* i18next-instrument-ignore: Mapbox is the logo's proper name. */}
            <img
              loading="lazy"
              src={mapboxLogo}
              alt="Mapbox"
              className="w-10"
            />
          </a>
        </span>
      </div>
    </EntityField>
  );
};

const MapboxStaticMapBase: YextComponentConfig<MapboxStaticProps> = {
  ...gridAtomPermissions,
  label: msg("components.mapboxStaticMap", "Mapbox Static Map"),
  fields: mapboxFields,
  defaultProps: {
    coordinate: {
      field: "yextDisplayCoordinate",
      constantValue: {
        latitude: 0,
        longitude: 0,
      },
    },
    mapStyle: "streets-v12",
  },
  layoutGenerationMetadata: {
    instructions:
      'Size the map with layout.aspectRatio. For a square, set layout.aspectRatio to "1 / 1" and clear any fixed layout.height or set it to "auto". Apply the same rule to any responsive override where the map should stay square.',
  },
  render: (props) => <MapboxStaticMapComponent {...props} fillContainer />,
};

export const config: SectionConfig = {
  id: "MapboxStaticMap",
  displayName: "Mapbox Static Map",
  description:
    "Displays a static Mapbox image centered on the entity's yextDisplayCoordinate or another coordinate field in the page stream.",
  pageSetTypes: ["ENTITY"],
  category: "Yext data",
};

export const MapboxStaticMap = withDesign(MapboxStaticMapBase);
