import type { MouseEvent } from "react";
import { setDeep } from "@puckeditor/core";
import { getDirections, Link } from "@yext/pages-components";
import {
  resolveComponentData,
  toPuckFields,
  useDocument,
  type InteractionRole,
  type PresetImageType,
  type SectionConfig,
  type YextComponentConfig,
  type YextCTAField,
} from "@yext/visual-editor";
import {
  getCTAType,
  presetImageIcons,
} from "@yext/visual-editor/section-library-support";
import { useTranslation } from "react-i18next";
import {
  itemBindingField,
  useItemValue,
  type ItemBinding,
} from "../shared/design/CollectionScope.tsx";
import { DesignElement } from "../shared/design/DesignElement.tsx";
import { designFields, renderDesignFields } from "../shared/design/fields.tsx";
import { useBackgroundContrastAttributes } from "../shared/design/backgroundContrast.ts";
import { automaticTypographyValue } from "../shared/design/controlContent.ts";
import { designIconOptions, designIcons } from "../shared/design/icons.ts";
import { safeLink } from "../shared/design/safeLink.ts";
import type { DesignProps, StyleGroups } from "../shared/design/styleSchema.ts";
import { designStyle } from "../shared/design/styles.ts";
import {
  interactionRoles,
  themeTypographyProperties,
  typographyPresetValue,
  typographyStyleClassName,
  type TypographyStyle,
} from "../shared/design/theme.ts";
import { CTA } from "../shared/sectionSupport/atoms/cta.tsx";

export type ButtonProps = DesignProps & {
  binding?: ItemBinding;
  cta: YextCTAField;
  action: "link" | "button" | "submit" | "reset";
  interactionRole?: InteractionRole;
  typographyRole?: TypographyStyle;
  openInNewTab: boolean | "data";
  presetImage?: PresetImageType;
  eventName?: string;
  icon?: keyof typeof designIcons | "";
  iconSize?: number;
  iconPosition?: "before" | "after";
};

export const Button: YextComponentConfig<ButtonProps> = {
  label: "Button / link",
  fields: {
    binding: itemBindingField(["cta"]),
    cta: { type: "ctaSelector", transform: true, label: "Link and label" },
    interactionRole: {
      type: "select",
      label: "Theme interaction style",
      generation: { required: false },
      options: interactionRoles.map((value) => ({
        value,
        label: value[0].toUpperCase() + value.slice(1).replace(/-/g, " "),
      })),
    },
    action: {
      type: "select",
      label: "Action",
      options: [
        { label: "Navigate to a link", value: "link" },
        { label: "Button", value: "button" },
        { label: "Submit enclosing form", value: "submit" },
        { label: "Reset enclosing form", value: "reset" },
      ],
    },
    openInNewTab: {
      type: "radio",
      label: "Open link in new tab",
      options: [
        { label: "Use link settings", value: "data" },
        { label: "Same tab", value: false },
        { label: "New tab", value: true },
      ],
    },
    presetImage: {
      type: "select",
      label: "Artwork for image links",
      generation: { required: false },
      options: Object.keys(presetImageIcons).map((value) => ({
        label: value.replace(/-/g, " "),
        value,
      })),
    },
    eventName: { type: "text", visible: false, generation: { exclude: true } },
    icon: {
      type: "select",
      label: "Optional icon",
      options: [{ label: "None", value: "" }, ...designIconOptions],
    },
    iconSize: {
      type: "number",
      label: "Icon size (px)",
      min: 1,
      generation: { required: false },
    },
    iconPosition: {
      type: "radio",
      label: "Icon position",
      options: [
        { label: "Before label", value: "before" },
        { label: "After label", value: "after" },
      ],
    },
    ...designFields,
  },
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    cta: {
      field: "",
      constantValueEnabled: true,
      constantValue: {
        label: { defaultValue: "Learn more" },
        link: "#",
        linkType: "URL",
      },
    },
    action: "link",
    interactionRole: "primary-button",
    openInNewTab: "data",
    presetImage: "app-store",
    eventName: "cta",
    layout: {
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minHeight: "44px",
      width: "fit-content",
      gap: "0.5rem",
    },
  },
  resolveFields: ({ props }, { metadata }) => {
    const document = metadata?.streamDocument;
    const resolved = resolveComponentData(
      props.cta,
      document?.locale ?? "en",
      document
    );
    const ctaType = resolved?.ctaType ?? getCTAType(props.cta).ctaType;
    const isPresetImageLink =
      props.action === "link" && ctaType === "presetImage";
    // A collection template can render both artwork and text links across its items.
    const showTextStyles = props.binding === "cta" || !isPresetImageLink;
    const fields = setDeep(
      Button.fields!,
      "interactionRole.visible",
      showTextStyles
    );
    return toPuckFields(
      setDeep(fields, "states.objectFields.active.visible", showTextStyles)
    );
  },
  resolveData: ({ props }) => {
    const { typographyRole } = props;
    if (!typographyRole) return { props };

    // Older buttons stored a single text style. Keep its settings editable individually.
    const typography = Object.fromEntries(
      Object.entries(themeTypographyProperties).map(([name, property]) => [
        name,
        typographyRole === "inherit"
          ? "inherit"
          : typographyPresetValue(typographyRole, property),
      ])
    );
    const overrides = (authored: DesignProps["typography"]) =>
      Object.fromEntries(
        Object.entries(authored ?? {})
          .filter(([, value]) => value)
          .map(([name, value]) => [
            name,
            value === automaticTypographyValue(themeTypographyProperties[name])
              ? (typography[name] ?? value)
              : value,
          ])
      );
    // In older responsive and state overrides, "Default" referred to the text style.
    const preserveDefaults = (
      groups?: Record<string, StyleGroups | undefined>
    ) =>
      groups &&
      Object.fromEntries(
        Object.entries(groups).map(([key, group]) => [
          key,
          group?.typography
            ? { ...group, typography: overrides(group.typography) }
            : group,
        ])
      );
    return {
      props: {
        ...props,
        typographyRole: undefined,
        typography: { ...typography, ...overrides(props.typography) },
        responsive: preserveDefaults(props.responsive),
        states: preserveDefaults(props.states),
      },
    };
  },
  render: ({
    cta,
    binding,
    action,
    openInNewTab,
    presetImage = "app-store",
    eventName = "cta",
    icon,
    iconSize,
    iconPosition = "after",
    interactionRole = "primary-button",
    typographyRole,
    puck,
    ...design
  }) => {
    const contrastAttributes = useBackgroundContrastAttributes(
      design,
      undefined,
      true
    );
    const document = useDocument();
    const { i18n } = useTranslation();
    const source = useItemValue(binding, cta);
    const resolved = resolveComponentData(source, i18n.language, document);
    const ctaType = resolved?.ctaType ?? getCTAType(source).ctaType;
    const label =
      resolveComponentData(resolved?.label ?? "", i18n.language, document) ||
      (ctaType === "getDirections"
        ? i18n.t("getDirections", "Get Directions")
        : puck.isEditing
          ? "Add link text"
          : "");
    const rawLink = resolveComponentData(
      resolved?.link ?? "",
      i18n.language,
      document
    );
    const typedLink =
      resolved?.linkType === "PHONE" && !rawLink.startsWith("tel:")
        ? `tel:${rawLink.replace(/[^+\d]/g, "")}`
        : resolved?.linkType === "EMAIL" && !rawLink.startsWith("mailto:")
          ? `mailto:${rawLink}`
          : rawLink;
    const href = safeLink(
      ctaType === "getDirections"
        ? getDirections(
            undefined,
            document.ref_listings,
            undefined,
            { provider: "google" },
            document.yextDisplayCoordinate
          ) || "#"
        : typedLink
    );
    const newTab =
      openInNewTab === "data" ? resolved?.openInNewTab : openInNewTab;
    // An unmapped collection link has no destination. Keep its editor target
    // selectable without creating an invalid anchor or a page-components Link.
    if (action === "link" && !href) {
      return puck.isEditing ? (
        <DesignElement
          as="span"
          elementRef={puck.dragRef}
          design={design}
          isEditing
          {...contrastAttributes}
          className={`sl-button sl-interaction-${interactionRole} ${typographyStyleClassName(typographyRole)}`}
          aria-disabled="true"
          title="Choose a link destination"
        >
          {label || "Choose a link"}
        </DesignElement>
      ) : (
        <></>
      );
    }
    if (ctaType === "presetImage" && action === "link") {
      const imageLink = (
        <CTA
          ctaType="presetImage"
          variant="link"
          label=""
          link={href}
          linkType="URL"
          normalizeLink={false}
          presetImageType={presetImage}
          eventName={eventName}
          openInNewTab={newTab}
          disabled={puck.isEditing}
          className="components sl-atom sl-button"
          style={designStyle(design, puck.isEditing)}
          ariaLabel={design.attributes?.ariaLabel}
          id={design.attributes?.htmlId}
        />
      );
      return puck.isEditing ? (
        <span
          style={{ display: "contents" }}
          ref={(element) => puck.dragRef?.(element?.firstElementChild ?? null)}
        >
          {imageLink}
        </span>
      ) : (
        imageLink
      );
    }
    if (!label) return <></>;
    const Icon = icon ? designIcons[icon] : undefined;
    const glyph = Icon ? (
      <Icon
        width={iconSize || "1em"}
        height={iconSize || "1em"}
        aria-hidden="true"
        focusable="false"
        style={{ flexShrink: 0, width: iconSize, height: iconSize }}
      />
    ) : null;
    return (
      <>
        <DesignElement
          elementRef={puck.dragRef}
          as={action === "link" ? Link : "button"}
          design={design}
          isEditing={puck.isEditing}
          {...contrastAttributes}
          className={`sl-button sl-interaction-${interactionRole} ${typographyStyleClassName(typographyRole)}`}
          {...(action === "link"
            ? {
                href,
                target: newTab ? "_blank" : undefined,
                rel: newTab ? "noopener noreferrer" : undefined,
                eventName: puck.isEditing ? undefined : eventName,
                obfuscate: false,
              }
            : { type: action })}
          onClick={
            puck.isEditing
              ? (event: MouseEvent) => event.preventDefault()
              : undefined
          }
        >
          {iconPosition === "before" && glyph}
          {label}
          {iconPosition === "after" && glyph}
        </DesignElement>
      </>
    );
  },
};

export const config: SectionConfig = {
  id: "Button",
  displayName: "Button / link",
  description:
    "Configurable button / link with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Content",
};
