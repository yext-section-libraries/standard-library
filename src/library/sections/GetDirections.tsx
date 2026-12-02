import { withDesign } from "../shared/design/withDesign.tsx";
import { gridAtomPermissions } from "../shared/gridAtomPermissions.ts";
import { setDeep } from "@puckeditor/core";
import "@yext/pages-components/style.css";
import {
  ThemeColor,
  ThemeOptions,
  msg,
  resolveComponentData,
  resolveDataFromParent,
  useDocument,
  TranslatableString,
  YextComponentConfig,
  YextFields,
  SectionConfig,
  getThemeColorCssValue,
} from "@yext/visual-editor";
import {
  CTA,
  CTAVariant,
  isCtaVariantWithColor,
} from "../shared/sectionSupport/atoms/cta.tsx";
import { useTranslation } from "react-i18next";
import { MapPin } from "lucide-react";

export type GetDirectionsProps = {
  label?: TranslatableString;
  variant: CTAVariant;
  includeCaret?: boolean;
  showDirectionsMarker?: boolean;
  markerSize?: number;
  markerColor?: ThemeColor;
  color?: ThemeColor;
  /** The text and icon color for the primary variant. */
  textColor?: ThemeColor;
};

const getDirectionsFields: YextFields<GetDirectionsProps> = {
  label: {
    type: "translatableString",
    label: msg("fields.label", "Label"),
    filter: { types: ["type.string"] },
    generation: { required: false },
  },
  variant: {
    label: msg("fields.variant", "Variant"),
    type: "radio",
    options: ThemeOptions.CTA_VARIANT,
  },
  includeCaret: {
    label: msg("theme.includeCaret", "Include Caret"),
    type: "radio",
    options: [
      { label: msg("fields.options.yes", "Yes"), value: true },
      { label: msg("fields.options.no", "No"), value: false },
    ],
    generation: { required: false },
  },
  showDirectionsMarker: {
    label: "Show leading directions pin",
    type: "radio",
    options: ThemeOptions.SHOW_HIDE,
    generation: {
      required: false,
      instructions:
        "Use when the source directions action has a leading map pin.",
    },
  },
  markerSize: {
    label: "Directions pin size (px)",
    type: "number",
    min: 1,
    generation: { required: false },
  },
  markerColor: {
    label: "Directions pin color",
    type: "basicSelector",
    options: "SITE_COLOR",
    generation: { required: false },
  },
  color: {
    type: "basicSelector",
    label: msg("fields.color", "Color"),
    options: "SITE_COLOR",
  },
  textColor: {
    type: "basicSelector",
    label: msg("fields.textColor", "Text Color"),
    options: "SITE_COLOR",
  },
};

const GetDirectionsComponent = ({
  label,
  variant,
  includeCaret,
  showDirectionsMarker,
  markerSize,
  markerColor,
  color,
  textColor,
}: GetDirectionsProps) => {
  const { t, i18n } = useTranslation();
  const document = useDocument();
  const customLabel = resolveComponentData(
    label ?? "",
    i18n.language,
    document
  )?.trim();
  const directionsLabel = customLabel || t("getDirections", "Get Directions");

  return (
    <CTA
      setPadding={true}
      ctaType="getDirections"
      eventName={`getDirections`}
      label={
        showDirectionsMarker ? (
          <span className="inline-flex items-center gap-2">
            <MapPin
              size={markerSize ?? "1em"}
              className="shrink-0"
              aria-hidden="true"
              focusable="false"
              style={{ color: getThemeColorCssValue(markerColor) }}
            />
            {directionsLabel}
          </span>
        ) : (
          directionsLabel
        )
      }
      ariaLabel={customLabel || undefined}
      linkType={"DRIVING_DIRECTIONS"}
      normalizeLink={false}
      target="_blank"
      variant={variant}
      alwaysHideCaret={includeCaret === false}
      color={color}
      textColor={textColor}
    />
  );
};

const GetDirectionsBase: YextComponentConfig<GetDirectionsProps> = {
  ...gridAtomPermissions,
  label: msg("components.getDirections", "Get Directions"),
  fields: getDirectionsFields,
  defaultProps: {
    label: { defaultValue: "" },
    variant: "primary",
    includeCaret: true,
  },
  resolveFields: (data) => {
    let updatedFields = resolveDataFromParent(getDirectionsFields, data);
    const ctaVariant = data.props.variant;
    const showColor = isCtaVariantWithColor(ctaVariant);
    updatedFields = setDeep(updatedFields, "color.visible", showColor);
    updatedFields = setDeep(
      updatedFields,
      "includeCaret.visible",
      ctaVariant === "link"
    );
    updatedFields = setDeep(
      updatedFields,
      "textColor.visible",
      ctaVariant === "primary"
    );
    updatedFields = setDeep(
      updatedFields,
      "markerSize.visible",
      data.props.showDirectionsMarker === true
    );
    updatedFields = setDeep(
      updatedFields,
      "markerColor.visible",
      data.props.showDirectionsMarker === true
    );
    return updatedFields;
  },
  render: (props) => <GetDirectionsComponent {...props} />,
};

export const config: SectionConfig = {
  id: "GetDirections",
  displayName: "Get Directions",
  description: "Displays a get directions call to action.",
  pageSetTypes: ["ENTITY"],
  category: "Yext data",
};

export const GetDirections = withDesign(GetDirectionsBase);
