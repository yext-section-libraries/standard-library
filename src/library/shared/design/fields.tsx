import React from "react";
import { createUsePuck, FieldGroup, FieldTab } from "@puckeditor/core";
import { useRestrictedGeneratedSectionStyles } from "@yext/visual-editor/section-library-support";
import type { YextFieldDefinition, YextFields } from "@yext/visual-editor";
import {
  styleSchema,
  styleGroupLabels,
  type DesignProps,
  type StyleGroup,
} from "./styleSchema.ts";
import {
  DesignNotice,
  ContentStyleHint,
  DesignPanel,
  StyleGroupEditor,
} from "./StyleControls.tsx";
import { z } from "zod";
import { generatedSectionStyleAllowlist } from "./styleCapabilities.ts";

const usePuck = createUsePuck();

const surfaceGenerationDescriptions: Record<string, string> = {
  backgroundColor:
    "A CSS color such as #FFFFFF, transparent, or var(--ve-color-primary). Use surface.backgroundImage for gradients and images.",
  backgroundImage:
    "A CSS background image or gradient. Use a raw CSS value such as linear-gradient(90deg, #F58220 0%, #F04E98 100%) or url(...), without square brackets or utility classes.",
};

export function styleGroupField(
  group: StyleGroup,
  override = false
): YextFieldDefinition {
  return {
    type: "custom",
    label: styleGroupLabels[group],
    generation: {
      required: false,
      sparseInsertion: true,
      schema: z
        .object(
          Object.fromEntries(
            Object.keys(styleSchema[group]).map((property) => {
              const schema = z.string().optional();
              const description =
                group === "surface"
                  ? surfaceGenerationDescriptions[property]
                  : undefined;
              return [
                property,
                description ? schema.describe(description) : schema,
              ];
            })
          )
        )
        .optional(),
    },
    render: ({ value, onChange, readOnly, id }) => (
      <StyleGroupEditor
        group={group}
        fieldId={id}
        value={value}
        onChange={onChange}
        readOnly={readOnly}
        override={override}
      />
    ),
  };
}

const groupFields = Object.fromEntries(
  (Object.keys(styleSchema) as StyleGroup[]).map((group) => [
    group,
    styleGroupField(group),
  ])
);
const overrideField = (label: string): YextFieldDefinition => ({
  type: "object",
  label,
  collapsible: true,
  defaultExpanded: false,
  variant: "flush",
  objectFields: Object.fromEntries(
    (Object.keys(styleSchema) as StyleGroup[]).map((group) => [
      group,
      styleGroupField(group, true),
    ])
  ),
  generation: { required: false, sparseInsertion: true },
});

export const designFields: YextFields<DesignProps> = {
  ...groupFields,
  responsive: {
    generation: { required: false, sparseInsertion: true },
    type: "object",
    label: "Responsive overrides",
    variant: "flush",
    objectFields: {
      tablet: overrideField("Tablet · 768–1023px · inherits Design"),
      mobile: overrideField("Mobile · below 768px"),
    },
  },
  states: {
    generation: { required: false, sparseInsertion: true },
    type: "object",
    label: "Interaction states",
    collapsible: true,
    defaultExpanded: false,
    variant: "flush",
    objectFields: {
      hover: overrideField("Hover · pointer devices"),
      focusVisible: overrideField("Keyboard focus"),
      active: { ...overrideField("Pressed"), visible: false },
    },
  },
  attributes: {
    generation: { required: false },
    type: "object",
    label: "HTML attributes",
    variant: "flush",
    objectFields: {
      htmlId: {
        type: "text",
        generation: { required: false },
        label: "Anchor ID (unique on the page)",
      },
      ariaLabel: {
        type: "text",
        generation: { required: false },
        label: "Accessible name (when needed)",
      },
      title: {
        type: "text",
        generation: { required: false },
        label: "Advisory title",
      },
      language: {
        type: "text",
        generation: { required: false },
        label: "Language code (inherits page language)",
      },
      direction: {
        type: "select",
        generation: { required: false },
        label: "Reading direction",
        options: [
          { label: "Inherit", value: "" },
          { label: "Left to right", value: "ltr" },
          { label: "Right to left", value: "rtl" },
        ],
      },
    },
  },
};

const appearanceKeys = new Set([
  "styles",
  "ctaStyles",
  "surfaceRole",
  "backgroundContrast",
  "typographyRole",
  "interactionRole",
]);
const accessibilityKeys = new Set(["as", "decorative", "altText", "loading"]);
const designKeys = new Set([
  ...Object.keys(designFields),
  "revealWhenHiddenInEditor",
]);

/** Puck renders the actual field nodes, so mapping, validation, and read-only state survive. */
export const renderDesignFields = function DesignFields({
  fields,
}: {
  fields: Record<string, React.ReactNode>;
}): React.ReactElement {
  const type = usePuck((state): string => state.selectedItem?.type ?? "");
  const restricted = useRestrictedGeneratedSectionStyles();
  const allowedGroups = Object.keys(
    generatedSectionStyleAllowlist[type] ?? {},
  ).filter((group): boolean => !!fields[group]);
  const content = Object.entries(fields).filter(
    ([key]): boolean =>
      !designKeys.has(key) &&
      !appearanceKeys.has(key) &&
      !accessibilityKeys.has(key),
  );
  return (
    <>
      {(!restricted || content.length > 0) && (
        <FieldTab label="Content">
          <FieldGroup label="Content" collapsible={false}>
            <ContentStyleHint />
            {content.map(([key, field]): React.ReactElement => (
              <React.Fragment key={key}>{field}</React.Fragment>
            ))}
          </FieldGroup>
        </FieldTab>
      )}
      {(!restricted || allowedGroups.length > 0) && (
        <FieldTab label="Design">
          {restricted ? (
            allowedGroups.map((group): React.ReactElement => (
              <React.Fragment key={group}>{fields[group]}</React.Fragment>
            ))
          ) : (
            <>
              <DesignNotice />
              <DesignPanel fields={fields} />
            </>
          )}
        </FieldTab>
      )}
      {!restricted &&
        (fields.responsive || fields.revealWhenHiddenInEditor) && (
          <FieldTab label="Responsive">
            <p style={{ fontSize: 13, lineHeight: 1.5 }}>
              Design is the default for every screen. Set exceptions here for
              tablet or mobile only. Clear an exception to use Design again.
            </p>
            {fields.responsive}
            {fields.revealWhenHiddenInEditor}
          </FieldTab>
        )}
      {(!restricted ||
        fields.as ||
        fields.decorative ||
        fields.altText ||
        fields.loading ||
        fields.attributes) && (
        <FieldTab label="Accessibility">
          {fields.as}
          {fields.decorative}
          {fields.altText}
          {fields.loading}
          {fields.attributes}
        </FieldTab>
      )}
    </>
  );
};
