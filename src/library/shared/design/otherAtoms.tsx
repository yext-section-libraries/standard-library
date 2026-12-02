import * as React from "react";
import { designIconOptions, designIcons as icons } from "./icons.ts";
import { registerOverlayPortal, type Slot } from "@puckeditor/core";
import { ChevronDown, Minus } from "lucide-react";
import {
  resolveComponentData,
  useDocument,
  type TranslatableString,
  type YextEntityField,
  type YextComponentConfig,
} from "@yext/visual-editor";
import { useTranslation } from "react-i18next";
import { designFields, renderDesignFields } from "./fields.tsx";
import { DesignElement } from "./DesignElement.tsx";
import type { DesignProps } from "./styleSchema.ts";
import { safeCssValue } from "./styles.ts";
import {
  itemBindingField,
  useItemValue,
  type ItemBinding,
} from "./CollectionScope.tsx";
import { constantText } from "./content.tsx";
import { structuralComponents } from "./containers.tsx";

export const dividerConfig: YextComponentConfig<DesignProps> = {
  label: "Divider",
  fields: designFields,
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    layout: { width: "100%" },
    spacing: { marginBlockStart: "0", marginBlockEnd: "0" },
    surface: {
      borderWidth: "1px 0 0",
      borderStyle: "solid",
      borderColor: "var(--ve-color-border)",
    },
  },
  render: ({ puck, ...design }) => (
    <DesignElement
      elementRef={puck.dragRef}
      as="hr"
      aria-label={
        design.attributes?.ariaLabel || (puck.isEditing ? "Divider" : undefined)
      }
      design={design}
      isEditing={puck.isEditing}
    />
  ),
};

export const spacerConfig: YextComponentConfig<DesignProps> = {
  label: "Spacer",
  fields: designFields,
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: { layout: { height: "var(--space-8, 2rem)", width: "100%" } },
  render: ({ puck, ...design }) => (
    <DesignElement
      elementRef={puck.dragRef}
      design={design}
      isEditing={puck.isEditing}
      aria-hidden={puck.isEditing ? undefined : true}
      aria-label={
        design.attributes?.ariaLabel || (puck.isEditing ? "Spacer" : undefined)
      }
    />
  ),
};

export type IconProps = DesignProps & {
  icon: keyof typeof icons;
  decorative: boolean;
};

export const iconConfig: YextComponentConfig<IconProps> = {
  label: "Icon",
  fields: {
    icon: {
      type: "select",
      label: "Icon",
      options: designIconOptions,
    },
    decorative: {
      type: "radio",
      label: "Icon purpose",
      options: [
        { label: "Decorative", value: true },
        { label: "Meaningful (set an accessible name)", value: false },
      ],
    },
    ...designFields,
  },
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    icon: "CheckCircle",
    decorative: true,
    layout: { width: "1.5rem", height: "1.5rem", display: "inline-flex" },
    typography: { color: "var(--ve-color-primary-solid)" },
  },
  render: ({ icon, decorative, puck, ...design }) => {
    const Icon = icons[icon] ?? icons.CheckCircle;
    return (
      <DesignElement
        elementRef={puck.dragRef}
        as="span"
        design={design}
        isEditing={puck.isEditing}
        aria-hidden={decorative && !puck.isEditing ? true : undefined}
        aria-label={
          design.attributes?.ariaLabel ||
          (puck.isEditing ? `${icon} icon` : undefined)
        }
        role={decorative ? undefined : "img"}
      >
        <Icon width="100%" height="100%" aria-hidden="true" focusable="false" />
      </DesignElement>
    );
  },
};

export type DisclosureProps = DesignProps & {
  binding?: ItemBinding;
  summary: YextEntityField<TranslatableString>;
  content: Slot;
  contentPlacement?: "inline" | "floating-start" | "floating-end";
  initiallyOpen: boolean;
  closeOnOutsideClick?: boolean;
  trigger?: "summary" | "hamburger";
  hideMarker?: boolean;
  indicator?: "none" | "plus-minus" | "chevron";
  indicatorPosition?: "after-label" | "end";
  indicatorSize?: number;
  indicatorColor?: string;
  revealWhenHiddenInEditor?: boolean;
};

const disclosurePlaceholder = "Your question";

export const disclosureConfig: YextComponentConfig<DisclosureProps> = {
  label: "Disclosure / accordion item",
  layoutGenerationMetadata: {
    instructions: [
      "For a navigation menu in a Disclosure, use a List (as ul) in its content slot. Give each destination its own ListItem containing a Button with action link and interactionRole navigation-link. Preserve link order, labels, destinations, and new-tab behavior. Use this structure even when the supplied links are written as HTML.",
      "When asked to populate or rewrite a menu stored as a link-only RichText, plan one existing-section task. Insert a List into the Disclosure's /content collection before the RichText, then remove that RichText in the same task. The List insertion must declare ListItem and Button as descendantTypes. Keep the existing Disclosure and unrelated children, and edit existing native link items in place when they already exist.",
      "Style the List with the menu panel's width, spacing, border, and matching theme surface. For a light page-colored panel inside a dark header, set the List surfaceRole to page so navigation links use the light-surface colors.",
      "When a menu should overlay the page without expanding the header, target the Disclosure and set contentPlacement to floating-start or floating-end to match the trigger alignment. Let the Disclosure position the panel. Leave the List in normal flow inside the panel, omitting any absolute positioning and offsets from the old RichText.",
    ].join(" "),
  },
  fields: {
    binding: itemBindingField(["title"]),
    summary: {
      type: "entityField",
      label: "Summary",
      filter: { types: ["type.string"] },
    },
    content: { type: "slot", visible: false, disallow: structuralComponents },
    contentPlacement: {
      type: "select",
      label: "Content placement",
      generation: {
        required: false,
        instructions:
          "Use floating-start or floating-end when the expanded content should overlay the page without increasing the container height. Use inline for an accordion that expands in the page flow.",
      },
      options: [
        { label: "Inline", value: "inline" },
        { label: "Floating (align start)", value: "floating-start" },
        { label: "Floating (align end)", value: "floating-end" },
      ],
    },
    trigger: {
      type: "select",
      label: "Trigger",
      generation: { required: false },
      options: [
        { label: "Summary text", value: "summary" },
        { label: "Hamburger menu", value: "hamburger" },
      ],
    },
    hideMarker: {
      type: "radio",
      label: "Hide default triangle",
      generation: { required: false },
      options: [
        { label: "No", value: false },
        { label: "Yes", value: true },
      ],
    },
    indicator: {
      type: "select",
      label: "Custom indicator",
      generation: { required: false },
      options: [
        { label: "None", value: "none" },
        { label: "Plus / minus", value: "plus-minus" },
        { label: "Chevron", value: "chevron" },
      ],
    },
    indicatorPosition: {
      type: "radio",
      label: "Custom indicator position",
      generation: { required: false },
      options: [
        { label: "After label", value: "after-label" },
        { label: "At far edge", value: "end" },
      ],
    },
    indicatorSize: {
      type: "number",
      label: "Custom indicator size (px)",
      min: 1,
      generation: { required: false },
    },
    indicatorColor: {
      type: "text",
      label: "Custom indicator color (CSS color or theme variable)",
      generation: { required: false },
    },
    initiallyOpen: {
      type: "radio",
      label: "Initially expanded",
      options: [
        { label: "No", value: false },
        { label: "Yes", value: true },
      ],
    },
    closeOnOutsideClick: {
      type: "radio",
      label: "Close on outside click",
      generation: {
        required: false,
        instructions:
          "Omit to use the default: floating and hamburger menus close on outside click, and inline disclosures stay open.",
      },
      options: [
        { label: "Yes", value: true },
        { label: "No", value: false },
      ],
    },
    revealWhenHiddenInEditor: {
      type: "radio",
      label: "Show in editor when hidden by display settings",
      generation: { required: false },
      options: [
        { label: "Yes", value: true },
        { label: "No", value: false },
      ],
    },
    ...designFields,
  },
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    summary: constantText(disclosurePlaceholder),
    contentPlacement: "inline",
    initiallyOpen: false,
    trigger: "summary",
    hideMarker: false,
    indicator: "none",
    indicatorPosition: "after-label",
    revealWhenHiddenInEditor: true,
    content: [],
    spacing: { paddingBlockStart: "1rem", paddingBlockEnd: "1rem" },
    surface: {
      borderWidth: "0 0 1px",
      borderStyle: "solid",
      borderColor: "var(--ve-color-border)",
    },
  },
  render: function Disclosure({
    summary,
    binding,
    content: Content,
    contentPlacement,
    initiallyOpen,
    closeOnOutsideClick,
    trigger,
    hideMarker,
    indicator,
    indicatorPosition,
    indicatorSize,
    indicatorColor,
    revealWhenHiddenInEditor = true,
    puck,
    ...design
  }) {
    const document = useDocument();
    const { i18n } = useTranslation();
    const text = resolveComponentData(
      useItemValue(binding, summary),
      i18n.language,
      document,
      {
        output: "plainText",
      }
    );
    const summaryRef = React.useRef<HTMLElement>(null);
    const hamburger = trigger === "hamburger";
    const floating =
      contentPlacement === "floating-start" ||
      contentPlacement === "floating-end";
    const showIndicator =
      !hamburger && (indicator === "chevron" || indicator === "plus-minus");
    const textAlign = safeCssValue(design.typography?.textAlign);
    const centeredScreens = [
      textAlign === "center" && "desktop",
      (safeCssValue(design.responsive?.tablet?.typography?.textAlign) ??
        textAlign) === "center" && "tablet",
      (safeCssValue(design.responsive?.mobile?.typography?.textAlign) ??
        textAlign) === "center" && "mobile",
    ]
      .filter(Boolean)
      .join(" ");
    const label = text || disclosurePlaceholder;
    const menuLabel = text === disclosurePlaceholder ? undefined : text;
    const [editorOpen, setEditorOpen] = React.useState<boolean>();
    const revealInEditor = puck.isEditing && revealWhenHiddenInEditor;
    const open = (puck.isEditing ? editorOpen : undefined) ?? initiallyOpen;
    const dismissOnOutsideClick =
      closeOnOutsideClick ?? (hamburger || floating);

    React.useEffect(() => {
      if (puck.isEditing) {
        return registerOverlayPortal(summaryRef.current, { disableDrag: true });
      }
    }, [puck.isEditing]);

    React.useEffect(() => {
      const details = summaryRef.current?.closest("details");
      if (!dismissOnOutsideClick || !details) return;
      const ownerDocument = details.ownerDocument;
      const dismiss = (event: PointerEvent) => {
        if (!details.open || event.composedPath().includes(details)) return;
        if (puck.isEditing) setEditorOpen(false);
        else details.open = false;
      };
      ownerDocument.addEventListener("pointerdown", dismiss, true);
      return () =>
        ownerDocument.removeEventListener("pointerdown", dismiss, true);
    }, [dismissOnOutsideClick, puck.isEditing]);

    return (
      <DesignElement
        elementRef={puck.dragRef}
        as="details"
        design={design}
        isEditing={revealInEditor}
        className={[
          hamburger && "sl-navigation-disclosure",
          floating && "sl-disclosure-floating",
          contentPlacement === "floating-end" && "sl-disclosure-align-end",
        ]
          .filter(Boolean)
          .join(" ")}
        onKeyDown={
          hamburger || floating
            ? (event: React.KeyboardEvent<HTMLDetailsElement>) => {
                if (event.key !== "Escape" || !event.currentTarget.open) return;
                event.preventDefault();
                event.stopPropagation();
                if (puck.isEditing) setEditorOpen(false);
                else event.currentTarget.open = false;
                summaryRef.current?.focus();
              }
            : undefined
        }
        {...{ open: open || undefined }}
      >
        <summary
          ref={summaryRef}
          className={
            hamburger || hideMarker || showIndicator
              ? "sl-disclosure-summary--no-marker"
              : undefined
          }
          aria-label={
            hamburger ? menuLabel || i18n.t("menu", "Menu") : undefined
          }
          onClick={
            puck.isEditing
              ? (event) => {
                  event.preventDefault();
                  setEditorOpen((wasOpen) => !(wasOpen ?? initiallyOpen));
                }
              : undefined
          }
          style={{
            cursor: "pointer",
            ...(showIndicator && { display: "grid", alignItems: "center" }),
            fontWeight: 600,
            minHeight: 44,
            paddingBlock: "0.5rem",
          }}
        >
          {hamburger ? (
            <icons.Menu width="1.5rem" height="1.5rem" aria-hidden="true" />
          ) : showIndicator ? (
            <span
              className="sl-disclosure-summary-row"
              data-sl-disclosure-center={centeredScreens || undefined}
              data-position={indicatorPosition}
              style={
                indicatorSize === undefined
                  ? undefined
                  : ({
                      "--sl-disclosure-indicator-size": `${indicatorSize}px`,
                    } as React.CSSProperties)
              }
            >
              <span className="sl-disclosure-label">{label}</span>
              <span
                className="sl-disclosure-indicator"
                aria-hidden="true"
                style={{
                  color: safeCssValue(indicatorColor),
                }}
              >
                {indicator === "chevron" ? (
                  <ChevronDown
                    className="sl-disclosure-chevron"
                    size="1em"
                    focusable="false"
                  />
                ) : (
                  <>
                    <icons.Plus
                      className="sl-disclosure-plus"
                      size="1em"
                      focusable="false"
                    />
                    <Minus
                      className="sl-disclosure-minus"
                      size="1em"
                      focusable="false"
                    />
                  </>
                )}
              </span>
            </span>
          ) : (
            label
          )}
        </summary>
        {Content({
          className: floating ? "sl-disclosure-panel" : undefined,
          style:
            hamburger || floating ? undefined : { paddingBlockStart: "1rem" },
          disallow: structuralComponents,
        })}
      </DesignElement>
    );
  },
};
