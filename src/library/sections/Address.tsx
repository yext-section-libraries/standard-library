import { withDesign } from "../shared/design/withDesign.tsx";
import { gridAtomPermissions } from "../shared/gridAtomPermissions.ts";
import { useTranslation } from "react-i18next";
import { MapPin } from "lucide-react";
import {
  ComponentData,
  DefaultComponentProps,
  PuckComponent,
  setDeep,
} from "@puckeditor/core";
import {
  AddressType,
  getDirections,
  Address as RenderAddress,
} from "@yext/pages-components";
import {
  useDocument,
  EntityField,
  YextEntityField,
  pt,
  msg,
  resolveComponentData,
  ThemeColor,
  ThemeOptions,
  resolveDataFromParent,
  YextComponentConfig,
  YextFields,
  getTextColorClass,
  getTextColorStyle,
} from "@yext/visual-editor/section-library-support";
import { SectionConfig } from "@yext/visual-editor";
import {
  CTA,
  CTAVariant,
  isCtaVariantWithColor,
} from "../shared/sectionSupport/atoms/cta.tsx";

/** Props for the Address component */
export interface AddressProps {
  data: {
    /** The address data to display. */
    address: YextEntityField<AddressType>;
  };

  styles: {
    /**
     * Whether to include the region in the Address
     * @defaultValue true
     */
    showRegion?: boolean;

    /**
     * Whether to include the country in the Address
     * @defaultValue false
     */
    showCountry?: boolean;

    /** Whether to include a "Get Directions" CTA to Google Maps */
    showGetDirectionsLink: boolean;

    /** The variant of the get directions button */
    ctaVariant: CTAVariant;

    /** Whether the Get Directions link can show its theme caret. */
    includeCaret?: boolean;

    /** Whether to show a map marker before the Get Directions label. */
    showDirectionsMarker?: boolean;

    color?: ThemeColor;

    /** The color of the address text. */
    textColor?: ThemeColor;

    /** The text and icon color for a primary get directions CTA. */
    ctaTextColor?: ThemeColor;
  };

  /** @internal */
  parentData?: {
    field: string;
    address?: AddressType;
  };
}

// Address field definition used in Address and CoreInfoSection
export const AddressDataField: YextFields<AddressProps["data"]> = {
  address: {
    type: "entityField",
    label: msg("fields.address", "Address"),
    filter: { types: ["type.address"] },
  },
};

// Address style fields used in Address and CoreInfoSection
export const AddressStyleFields: YextFields<AddressProps["styles"]> = {
  showRegion: {
    generation: { required: false },
    label: msg("fields.showRegion", "Show Region"),
    type: "radio",
    options: [
      { label: msg("fields.options.yes", "Yes"), value: true },
      { label: msg("fields.options.no", "No"), value: false },
    ],
  },
  showCountry: {
    generation: { required: false },
    label: msg("fields.showCountry", "Show Country"),
    type: "radio",
    options: [
      { label: msg("fields.options.yes", "Yes"), value: true },
      { label: msg("fields.options.no", "No"), value: false },
    ],
  },
  showGetDirectionsLink: {
    label: msg("fields.showGetDirectionsLink", "Show Get Directions Link"),
    type: "radio",
    options: [
      { label: msg("fields.options.yes", "Yes"), value: true },
      { label: msg("fields.options.no", "No"), value: false },
    ],
  },
  ctaVariant: {
    label: msg("fields.ctaVariant", "CTA Variant"),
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
    generation: {
      required: false,
      instructions: "Set to false to hide the Get Directions link caret.",
    },
  },
  showDirectionsMarker: {
    label: msg("fields.showIcon", "Show Icon"),
    type: "radio",
    options: ThemeOptions.SHOW_HIDE,
    generation: {
      required: false,
      instructions: "Shows a map marker icon before the Get Directions label.",
    },
  },
  color: {
    generation: {
      required: false,
      instructions:
        "Controls the Get Directions link color or button background color.",
    },
    type: "basicSelector",
    label: msg("fields.linkColor", "Link Color"),
    options: "SITE_COLOR",
  },
  textColor: {
    type: "basicSelector",
    label: msg("fields.textColor", "Text Color"),
    options: "SITE_COLOR",
  },
  ctaTextColor: {
    generation: {
      instructions: "Controls the Get Directions button text and icon colors.",
    },
    type: "basicSelector",
    label: msg("fields.textColor", "Text Color"),
    options: "SITE_COLOR",
  },
};

export const addressFields: YextFields<AddressProps> = {
  data: {
    type: "object",
    label: msg("fields.data", "Data"),
    objectFields: AddressDataField,
  },
  styles: {
    type: "object",
    label: msg("fields.styles", "Styles"),
    objectFields: AddressStyleFields,
  },
};

const AddressComponent: PuckComponent<AddressProps> = (props) => {
  const { data, styles, puck, parentData } = props;
  const { t, i18n } = useTranslation();
  const streamDocument = useDocument();
  const directionsLabel = t("getDirections", "Get Directions");

  const resolvedColor = styles.color;
  const address =
    parentData?.address ??
    (resolveComponentData(
      data.address,
      i18n.language,
      streamDocument
    ) as unknown as AddressType | undefined);

  const listings = streamDocument.ref_listings ?? [];
  const listingsLink = getDirections(
    undefined,
    listings,
    undefined,
    { provider: "google" },
    undefined
  );
  const addressLink = getDirections(
    address as AddressType,
    undefined,
    undefined,
    { provider: "google" }
  );

  // If ref_listings doesn't exist or the address field selected isn't just address, use the address link.
  const useAddressLink: boolean =
    data.address.field !== "address" || !streamDocument.ref_listings?.length;

  // Only show the address component if there's at least one line of the address
  const showAddress = !!(
    address?.line1 ||
    address?.line2 ||
    address?.city ||
    address?.region ||
    address?.postalCode
  );

  return showAddress ? (
    <div
      className={`flex flex-col gap-2 ve-theme-body ${getTextColorClass(styles.textColor) ?? ""}`}
      style={getTextColorStyle(styles.textColor)}
    >
      <EntityField
        displayName={parentData ? parentData.field : pt("address", "Address")}
        fieldId={data.address.field}
        constantValueEnabled={!parentData && data.address.constantValueEnabled}
      >
        <RenderAddress
          address={address}
          showRegion={styles.showRegion}
          showCountry={styles.showCountry}
        />
      </EntityField>
      {(useAddressLink ? !!addressLink : !!listingsLink) &&
        styles.showGetDirectionsLink && (
          <CTA
            setPadding={true}
            ctaType="getDirections"
            eventName={`getDirections`}
            link={useAddressLink ? addressLink : listingsLink}
            label={
              styles.showDirectionsMarker ? (
                <span className="inline-flex items-center gap-2">
                  <MapPin
                    size="1em"
                    className="shrink-0"
                    aria-hidden="true"
                    focusable="false"
                  />
                  {directionsLabel}
                </span>
              ) : (
                directionsLabel
              )
            }
            linkType="DRIVING_DIRECTIONS"
            normalizeLink={false}
            target="_blank"
            variant={styles.ctaVariant}
            alwaysHideCaret={styles.includeCaret === false}
            color={resolvedColor}
            textColor={styles.ctaTextColor}
          />
        )}
    </div>
  ) : puck.isEditing ? (
    <div className="min-h-[40px]"></div>
  ) : (
    <></>
  );
};

export const resolveAddressFields = (
  data: Omit<
    ComponentData<AddressProps, string, Record<string, DefaultComponentProps>>,
    "type"
  >
) => {
  let updatedFields = resolveDataFromParent(addressFields, data);
  const showGetDirectionsLink = data.props.styles.showGetDirectionsLink;
  updatedFields = setDeep(
    updatedFields,
    "styles.objectFields.ctaVariant.visible",
    showGetDirectionsLink
  );
  const ctaVariant = data.props.styles.ctaVariant;
  updatedFields = setDeep(
    updatedFields,
    "styles.objectFields.includeCaret.visible",
    showGetDirectionsLink && ctaVariant === "link"
  );
  updatedFields = setDeep(
    updatedFields,
    "styles.objectFields.showDirectionsMarker.visible",
    showGetDirectionsLink
  );
  const showColor = isCtaVariantWithColor(ctaVariant);
  updatedFields = setDeep(
    updatedFields,
    "styles.objectFields.color.visible",
    showGetDirectionsLink && showColor
  );
  updatedFields = setDeep(
    updatedFields,
    "styles.objectFields.ctaTextColor.visible",
    showGetDirectionsLink && ctaVariant === "primary"
  );

  return updatedFields;
};

const AddressBase: YextComponentConfig<AddressProps> = {
  ...gridAtomPermissions,
  label: msg("components.address", "Address"),
  fields: addressFields,
  defaultProps: {
    data: {
      address: {
        field: "address",
        constantValue: {
          line1: "",
          city: "",
          region: "",
          postalCode: "",
          countryCode: "",
        },
      },
    },
    styles: {
      showRegion: true,
      showCountry: false,
      showGetDirectionsLink: true,
      ctaVariant: "link",
      includeCaret: true,
      showDirectionsMarker: false,
    },
  },
  resolveFields: resolveAddressFields,
  render: (props) => <AddressComponent {...props} />,
};

export const config: SectionConfig = {
  id: "Address",
  displayName: "Address",
  description: "Displays an entity's address.",
  pageSetTypes: ["ENTITY"],
  category: "Yext data",
};

export const Address = withDesign(AddressBase, "address");
