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
import { designFields } from "../shared/design/fields.tsx";
import {
  constantText,
  textDataField,
  typographyStyleField,
  type TextContentProps,
} from "../shared/design/textFields.ts";
import { typographyStyleClassName } from "../shared/design/theme.ts";
import { Heading } from "./Heading.tsx";

export const Paragraph: YextComponentConfig<TextContentProps> = {
  ...Heading,
  label: "Paragraph",
  fields: {
    ...designFields,
    binding: itemBindingField(["title", "body", "eyebrow", "value"]),
    data: textDataField(),
    typographyRole: typographyStyleField,
    as: {
      type: "select",
      label: "HTML element",
      options: ["p", "span", "div"].map((value) => ({ label: value, value })),
    },
  },
  defaultProps: {
    ...Heading.defaultProps,
    as: "p",
    data: { text: constantText("Add your text here.") },
    typography: {},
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
    return (
      <>
        <DesignElement
          elementRef={puck.dragRef}
          as={["p", "span", "div"].includes(as) ? as : "p"}
          className={typographyStyleClassName(typographyRole ?? "inherit")}
          design={design}
          isEditing={puck.isEditing}
        >
          {text || "Add text"}
        </DesignElement>
      </>
    );
  },
};

export const config: SectionConfig = {
  id: "Paragraph",
  displayName: "Paragraph",
  description:
    "Configurable paragraph with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Content",
};
