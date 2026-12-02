import {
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
  constantText,
  textDataField,
  typographyStyleField,
  type TextContentProps,
} from "../shared/design/textFields.ts";
import {
  headingRole,
  typographyStyleClassName,
} from "../shared/design/theme.ts";

// Native fields opt into Puck transforms for mapping overlays. Direct Render
// callers can still supply authored values. Avoid tooltip DOM wrappers here:
// the semantic element must remain the actual grid/flex item in the editor.
const headingTag = (tag: TextContentProps["as"]) =>
  /^h[1-6]$/.test(tag) ? tag : "h2";

export const Heading: YextComponentConfig<TextContentProps> = {
  label: "Heading",
  fields: {
    binding: itemBindingField(["title", "eyebrow", "value"]),
    data: textDataField(),
    typographyRole: typographyStyleField,
    as: {
      type: "select",
      label: "Heading level",
      options: ["h1", "h2", "h3", "h4", "h5", "h6"].map((value) => ({
        label: value,
        value,
      })),
    },
    ...designFields,
  },
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    data: { text: constantText("Your heading") },
    as: "h2",
    typography: {
      textWrap: "balance",
    },
    spacing: { marginBlockStart: "0", marginBlockEnd: "0" },
  },
  render: ({ data, binding, as, typographyRole, puck, ...design }) => {
    const document = useDocument();
    const { i18n } = useTranslation();
    const text = resolveComponentData(
      useItemValue(binding, data.text),
      i18n.language,
      document,
      { output: "plainText" }
    );
    if (!text && !puck.isEditing) return <></>;
    const tag = headingTag(as);
    return (
      <>
        <DesignElement
          elementRef={puck.dragRef}
          as={tag}
          className={typographyStyleClassName(typographyRole, headingRole(tag))}
          design={design}
          isEditing={puck.isEditing}
        >
          {text || "Your heading"}
        </DesignElement>
      </>
    );
  },
};

export const config: SectionConfig = {
  id: "Heading",
  displayName: "Heading",
  description:
    "Configurable heading with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Content",
};
