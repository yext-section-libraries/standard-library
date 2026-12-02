import { withDesign } from "../shared/design/withDesign.tsx";
import { gridAtomPermissions } from "../shared/gridAtomPermissions.ts";
import { useTranslation } from "react-i18next";
import {
  useDocument,
  resolveComponentData,
  EntityField,
  YextEntityField,
  msg,
  pt,
  TranslatableString,
  ThemeColor,
  ThemeOptions,
  SurfaceValue,
  resolveDataFromParent,
  YextComponentConfig,
  YextFields,
  SectionConfig,
} from "@yext/visual-editor";
import { PhoneAtom } from "../shared/sectionSupport/atoms/phone.tsx";

/** The props for the Phone component */
export interface PhoneProps {
  data: {
    /** The phone number data to display */
    number: YextEntityField<string>;
    /** The text to display before the phone number */
    label: TranslatableString;
  };

  styles: {
    /** Whether to format the phone number like a domestic or international number */
    phoneFormat: "domestic" | "international";
    /** Whether to make the phone number a clickable link */
    includePhoneHyperlink: boolean;
    /** Whether to include the phone icon, defaults to true */
    includeIcon?: boolean;
    iconTreatment?: "badge" | "inline";
    /** The color applied to both the phone icon background and the phone link. */
    color?: ThemeColor;
    backgroundColor?: SurfaceValue;
    /** The color of the phone label. */
    labelColor?: ThemeColor;
    /** The color of the phone icon. */
    iconColor?: ThemeColor;
    /** The size of the phone icon glyph in pixels. */
    iconSize?: number;
  };

  /** @internal */
  parentData?: {
    field: string;
    phoneNumber?: string;
  };
}

// Phone field definitions used in Phone and CoreInfoSection
export const PhoneDataFields: YextFields<PhoneProps["data"]> = {
  number: {
    generation: {
      instructions: "The entity phone field; never generate a phone number.",
    },
    type: "entityField",
    label: msg("fields.phoneNumber", "Phone Number"),
    filter: {
      types: ["type.phone"],
    },
  },
  label: {
    type: "translatableString",
    label: msg("fields.label", "Label"),
    filter: { types: ["type.string"] },
  },
};

// Phone style definitions used in Phone and CoreInfoSection
export const PhoneStyleFields: YextFields<PhoneProps["styles"]> = {
  backgroundColor: { type: "surface", generation: { required: false } },
  color: {
    generation: {
      instructions: "Controls the phone link color.",
    },
    type: "basicSelector",
    label: msg("fields.linkColor", "Link Color"),
    options: "SITE_COLOR",
  },
  labelColor: {
    type: "basicSelector",
    label: msg("fields.labelColor", "Label Color"),
    options: "SITE_COLOR",
  },
  iconColor: {
    type: "basicSelector",
    label: msg("fields.iconColor", "Icon Color"),
    options: "SITE_COLOR",
  },
  iconSize: {
    type: "number",
    label: msg("fields.iconSize", "Icon Size (px)"),
    min: 1,
    generation: { required: false },
  },
  iconTreatment: {
    type: "radio",
    label: "Phone icon treatment",
    options: [
      { label: "Badge", value: "badge" },
      { label: "Inline", value: "inline" },
    ],
    generation: {
      required: false,
      instructions:
        "Use inline for a handset without a filled badge. The default badge is circular.",
    },
  },
  phoneFormat: {
    label: msg("fields.phoneFormat", "Phone Format"),
    type: "radio",
    options: ThemeOptions.PHONE_OPTIONS,
  },
  // By adding `<boolean>`, we make the type explicit.
  includePhoneHyperlink: {
    label: msg("fields.includePhoneHyperlink", "Include Phone Hyperlink"),
    type: "radio",
    options: [
      { label: msg("fields.options.yes", "Yes"), value: true },
      { label: msg("fields.options.no", "No"), value: false },
    ],
  },
  includeIcon: {
    generation: {
      required: false,
    },
    label: msg("fields.showIcon", "Show Icon"),
    type: "radio",
    options: ThemeOptions.SHOW_HIDE,
  },
};

export const defaultPhoneDataProps: PhoneProps["data"] = {
  number: {
    field: "mainPhone",
    constantValue: "",
  },
  label: { defaultValue: "Phone" },
};

export const PhoneFields: YextFields<PhoneProps> = {
  data: {
    type: "object",
    label: msg("fields.data", "Data"),
    objectFields: PhoneDataFields,
  },
  styles: {
    type: "object",
    label: msg("fields.styles", "Styles"),
    objectFields: PhoneStyleFields,
  },
};

const PhoneComponent = ({ data, styles, parentData }: PhoneProps) => {
  const { i18n } = useTranslation();
  const streamDocument = useDocument();
  const resolvedPhone =
    parentData?.phoneNumber ??
    resolveComponentData(data.number, i18n.language, streamDocument);

  if (!resolvedPhone) {
    return;
  }

  return (
    <EntityField
      displayName={
        parentData ? parentData.field : pt("fields.phoneNumber", "Phone Number")
      }
      fieldId={data.number.field}
      constantValueEnabled={!parentData && data.number.constantValueEnabled}
    >
      <PhoneAtom
        backgroundColor={styles.backgroundColor ?? styles.color}
        linkColor={styles.color}
        labelColor={styles.labelColor}
        iconColor={styles.iconColor}
        iconSize={styles.iconSize}
        iconTreatment={styles.iconTreatment}
        eventName={`phone`}
        format={styles.phoneFormat}
        label={resolveComponentData(data.label, i18n.language, streamDocument)}
        phoneNumber={resolvedPhone}
        includeHyperlink={styles.includePhoneHyperlink}
        includeIcon={styles.includeIcon ?? true}
      />
    </EntityField>
  );
};

const PhoneBase: YextComponentConfig<PhoneProps> = {
  ...gridAtomPermissions,
  label: msg("components.phone", "Phone"),
  fields: PhoneFields,
  defaultProps: {
    data: defaultPhoneDataProps,
    styles: {
      backgroundColor: "muted",
      phoneFormat: "domestic",
      includePhoneHyperlink: true,
      includeIcon: true,
    },
  },
  resolveFields: (data) => resolveDataFromParent(PhoneFields, data),
  render: (props) => <PhoneComponent {...props} />,
};

export const config: SectionConfig = {
  id: "Phone",
  displayName: "Phone",
  description: "Renders a phone number.",
  pageSetTypes: ["ENTITY"],
  category: "Yext data",
};

export const Phone = withDesign(PhoneBase);
