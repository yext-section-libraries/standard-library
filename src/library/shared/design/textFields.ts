import type {
  TranslatableRichText,
  TranslatableString,
  YextEntityField,
  YextFieldDefinition,
} from "@yext/visual-editor";
import type { ItemBinding } from "./CollectionScope.tsx";
import type { DesignProps } from "./styleSchema.ts";
import { typographyStyleOptions, type TypographyStyle } from "./theme.ts";

export const constantText = (
  text: string
): YextEntityField<TranslatableString> => ({
  field: "",
  constantValue: { defaultValue: text },
  constantValueEnabled: true,
});

export type TextContentProps = DesignProps & {
  binding?: ItemBinding;
  typographyRole?: TypographyStyle;
  data: { text: YextEntityField<TranslatableString | TranslatableRichText> };
  as: "p" | "span" | "div" | "h1" | "h2" | "h3" | "h4" | "h5" | "h6";
};

export const typographyStyleField = {
  type: "select",
  label: "Typography Style",
  generation: { required: false },
  options: [{ label: "Inherit", value: "inherit" }, ...typographyStyleOptions],
} satisfies YextFieldDefinition;

export const textDataField = (
  rich = false
): YextFieldDefinition<TextContentProps["data"]> => ({
  type: "object" as const,
  label: "Text source",
  variant: "flush" as const,
  objectFields: {
    text: {
      type: "entityField" as const,
      transform: true,
      label: "Text",
      filter: { types: ["type.string", "type.rich_text_v2"] },
      constantValueFilter: {
        types: [rich ? "type.rich_text_v2" : "type.string"],
      },
    },
  },
});
