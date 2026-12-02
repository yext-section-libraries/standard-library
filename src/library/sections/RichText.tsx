import {
  getDefaultRTF,
  resolveComponentData,
  useDocument,
  type SectionConfig,
  type YextComponentConfig,
} from "@yext/visual-editor";
import { useTranslation } from "react-i18next";
import {
  itemBindingField,
  useItemValue,
} from "../shared/design/CollectionScope.tsx";
import { DesignElement } from "../shared/design/DesignElement.tsx";
import { designFields, renderDesignFields } from "../shared/design/fields.tsx";
import {
  textDataField,
  typographyStyleField,
  type TextContentProps,
} from "../shared/design/textFields.ts";
import { typographyStyleClassName } from "../shared/design/theme.ts";

export const RichText: YextComponentConfig<Omit<TextContentProps, "as">> = {
  label: "Rich text",
  layoutGenerationMetadata: {
    instructions:
      "Use for formatted prose, including links within prose. For a navigation menu whose content is a group of links, use a List with ListItem and Button link children. When editing an existing link-only RichText menu, plan a structural replacement with those native components instead of updating its HTML.",
  },
  fields: {
    binding: itemBindingField(["body", "title"]),
    data: textDataField(true),
    typographyRole: typographyStyleField,
    ...designFields,
  },
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    data: {
      text: {
        field: "",
        constantValueEnabled: true,
        constantValue: {
          defaultValue: getDefaultRTF("Tell your story here."),
        },
      },
    },
  },
  render: ({ data, binding, typographyRole, puck, ...design }) => {
    const document = useDocument();
    const { i18n } = useTranslation();
    const content = resolveComponentData(
      useItemValue(binding, data.text),
      i18n.language,
      document,
      {
        typographyRole:
          typographyRole === "inherit" ? undefined : typographyRole || "body",
      }
    );
    if (!content && !puck.isEditing) return <></>;
    return (
      <>
        <DesignElement
          elementRef={puck.dragRef}
          design={design}
          isEditing={puck.isEditing}
          className={`sl-rich-text ${typographyStyleClassName(typographyRole, "body")}`}
        >
          {content || "Add rich text"}
        </DesignElement>
      </>
    );
  },
};

export const config: SectionConfig = {
  id: "RichText",
  displayName: "Rich text",
  description:
    "Configurable rich text with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Content",
};
