import * as React from "react";
import {
  createUsePuck,
  Render,
  type Config,
  type Content,
  type Metadata,
  type Slot,
  type SlotComponent,
} from "@puckeditor/core";
import {
  createItemSource,
  useDocument,
  type EnhancedTranslatableCTA,
  type TranslatableString,
  type TranslatableRichText,
  type SectionConfig,
  type YextComponentConfig,
  type YextEntityField,
} from "@yext/visual-editor";
import { createYextFieldTransforms } from "@yext/visual-editor/section-library-support";
import { useTranslation } from "react-i18next";
import { CollectionScope } from "../shared/design/CollectionScope.tsx";
import {
  designFields,
  renderDesignFields as DesignFields,
} from "../shared/design/fields.tsx";
import { structuralComponents } from "../shared/design/containers.tsx";
import type { DesignProps } from "../shared/design/styleSchema.ts";
import { designAttributes, designStyle } from "../shared/design/styles.ts";
import { constantText } from "../shared/design/textFields.ts";
import { Button } from "./Button.tsx";
import { Card } from "./Card.tsx";
import { Heading } from "./Heading.tsx";
import { Image } from "./Image.tsx";
import type { ImageWrapperProps } from "./ImageWrapper.tsx";
import { RichText } from "./RichText.tsx";

type Item = {
  title: YextEntityField<TranslatableString>;
  body: YextEntityField<TranslatableRichText>;
  image: ImageWrapperProps["data"]["image"];
  cta: YextEntityField<EnhancedTranslatableCTA>;
  eyebrow: YextEntityField<TranslatableString>;
  value: YextEntityField<TranslatableString>;
};

export const collectionSource = createItemSource<Item>({
  label: "Items",
  mappingFields: {
    title: {
      type: "entityField",
      label: "Title",
      filter: { types: ["type.string"] },
    },
    body: {
      type: "entityField",
      label: "Body",
      filter: { types: ["type.rich_text_v2", "type.string"] },
    },
    image: {
      type: "entityField",
      label: "Image",
      filter: { types: ["type.image"] },
    },
    cta: {
      type: "entityField",
      label: "Call to action",
      filter: { types: ["type.cta"] },
    },
    eyebrow: {
      type: "entityField",
      label: "Eyebrow",
      filter: { types: ["type.string"] },
    },
    value: {
      type: "entityField",
      label: "Supporting text",
      filter: { types: ["type.string", "type.decimal"] },
    },
  },
  defaultValues: ["First item", "Second item", "Third item"].map((title) => ({
    title: constantText(title),
    body: { ...RichText.defaultProps!.data.text },
    image: Image.defaultProps!.data.image,
    cta: Button.defaultProps!.cta,
    eyebrow: constantText(""),
    value: constantText(""),
  })),
});

export type CollectionProps = DesignProps & {
  items: typeof collectionSource.value;
  template: Slot;
  as: "div" | "ul" | "ol";
};

type CollectionItemsProps = {
  records: Record<string, unknown>[];
  itemTag: "div" | "li";
  template: SlotComponent;
};

const usePuck = createUsePuck();

const CollectionItems = ({
  records,
  itemTag,
  template,
  renderPreview,
}: CollectionItemsProps & {
  renderPreview?: () => React.ReactNode;
}) => {
  return records.map((item, index) => (
    <CollectionScope.Provider key={index} value={{ item, index }}>
      {renderPreview && index > 0
        ? renderPreview()
        : template({
            as: itemTag,
            className: "sl-collection-item",
            disallow: structuralComponents,
          })}
    </CollectionScope.Provider>
  ));
};

const EditingCollectionItems = ({
  id,
  metadata,
  itemTag,
  ...props
}: CollectionItemsProps & {
  id: string;
  metadata: Metadata;
}) => {
  const components = usePuck((state) => state.config.components);
  const template = usePuck((state): Content | undefined =>
    state.getSelectorForId(id)
      ? state.getItemById(id)?.props.template
      : undefined
  );
  // Mount one editable slot and render the current template for the other records.
  const previewConfig = React.useMemo<
    Config<{ root: { template: Slot } }>
  >(() => {
    const slotProps = {
      as: itemTag,
      className: "sl-collection-item",
      inert: "",
    };
    return {
      components,
      root: {
        fields: { template: { type: "slot" } },
        render: ({ template }) => <>{template(slotProps)}</>,
      },
    };
  }, [components, itemTag]);
  const document = useDocument();
  const { i18n } = useTranslation();
  const fieldTransforms = React.useMemo(
    () => createYextFieldTransforms(document, i18n.language),
    [document, i18n.language]
  );
  const previewData = {
    root: { props: { template: template ?? [] } },
    content: [],
  };
  const records = props.records.length ? props.records : [{}];
  return (
    <CollectionItems
      {...props}
      itemTag={itemTag}
      records={records}
      renderPreview={() => (
        <Render
          config={previewConfig}
          data={previewData}
          metadata={metadata}
          fieldTransforms={fieldTransforms}
        />
      )}
    />
  );
};

export const Collection: YextComponentConfig<CollectionProps> = {
  label: "Collection",
  inline: true,
  fields: {
    items: collectionSource.field,
    template: { type: "slot", visible: false, disallow: structuralComponents },
    as: {
      type: "select",
      label: "Collection HTML element",
      options: [
        { label: "Grid / group", value: "div" },
        { label: "Unordered list", value: "ul" },
        { label: "Ordered list", value: "ol" },
      ],
    },
    ...designFields,
  },
  renderFields: ({ fields }): React.ReactElement => (
    <DesignFields
      fields={{
        templateInstructions: (
          <p style={{ fontSize: 13, lineHeight: 1.5 }}>
            Choose a list in Items, then map its fields below. Use Collection
            item fields as content sources in the template. Edit the first card
            to update the template shared by every card.
          </p>
        ),
        ...fields,
      }}
    />
  ),
  defaultProps: {
    items: collectionSource.defaultValue,
    as: "div",
    layout: {
      display: "grid",
      gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 18rem), 1fr))",
      gap: "var(--space-8, 2rem)",
    },
    spacing: {
      paddingInlineStart: "0",
      marginBlockStart: "0",
      marginBlockEnd: "0",
    },
    template: [
      {
        type: "Card",
        props: {
          ...Card.defaultProps,
          content: [
            {
              type: "Image",
              props: { ...Image.defaultProps, binding: "image" },
            },
            {
              type: "Heading",
              props: {
                ...Heading.defaultProps,
                as: "h3",
                binding: "title",
              },
            },
            {
              type: "RichText",
              props: { ...RichText.defaultProps, binding: "body" },
            },
            {
              type: "Button",
              props: { ...Button.defaultProps, binding: "cta" },
            },
          ],
        },
      },
    ],
  },
  render: ({ items, template: Template, as, puck, id, ...design }) => {
    const document = useDocument();
    const records = collectionSource.resolveItems(items, document);
    if (!puck.isEditing && !records.length) return <></>;
    const Tag = as === "ul" || as === "ol" ? as : "div";
    const itemTag = Tag === "div" ? "div" : "li";
    return (
      <Tag
        ref={puck.dragRef}
        className="components sl-atom"
        role={Tag === "div" ? undefined : "list"}
        {...designAttributes(design.attributes)}
        style={designStyle(design, puck.isEditing)}
      >
        {puck.isEditing ? (
          <EditingCollectionItems
            id={id}
            metadata={puck.metadata}
            records={records}
            itemTag={itemTag}
            template={Template}
          />
        ) : (
          <CollectionItems
            records={records}
            itemTag={itemTag}
            template={Template}
          />
        )}
      </Tag>
    );
  },
};

export const config: SectionConfig = {
  id: "Collection",
  displayName: "Collection",
  description:
    "Repeat any editable card or layout using manual items or a mapped Yext list. Edit the template once to update every item.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Patterns",
};
