import {
  isLocalizedAssetImage,
  resolveComponentData,
  resolveLocalizedAssetImage,
  useDocument,
  type SectionConfig,
  type TranslatableString,
  type YextComponentConfig,
  type YextEntityField,
} from "@yext/visual-editor";
import { useTranslation } from "react-i18next";
import {
  itemBindingField,
  useItemValue,
  type ItemBinding,
} from "../shared/design/CollectionScope.tsx";
import { DesignElement } from "../shared/design/DesignElement.tsx";
import { designFields, renderDesignFields } from "../shared/design/fields.tsx";
import { safeLink } from "../shared/design/safeLink.ts";
import type { DesignProps } from "../shared/design/styleSchema.ts";
import { getImageAltText } from "../shared/sectionSupport/atoms/image.tsx";
import {
  getImageUrl,
  imageDefaultProps,
  type ImageWrapperProps,
} from "./ImageWrapper.tsx";

export type PictureProps = DesignProps &
  Pick<ImageWrapperProps, "data"> & {
    binding?: ItemBinding;
    altText?: YextEntityField<TranslatableString>;
    decorative: boolean;
    loading: "lazy" | "eager";
    sizes?: string;
  };

export const Image: YextComponentConfig<PictureProps> = {
  label: "Image",
  fields: {
    binding: itemBindingField(["image"]),
    data: {
      type: "object",
      label: "Image source",
      variant: "flush",
      objectFields: {
        image: {
          type: "entityField",
          transform: true,
          label: "Image",
          filter: { types: ["type.image"] },
        },
        link: {
          type: "translatableString",
          label: "Optional image link",
          generation: { required: false },
        },
      },
    },
    altText: {
      type: "entityField",
      transform: true,
      label: "Alternative text (defaults to image description)",
      filter: { types: ["type.string"] },
    },
    decorative: {
      type: "radio",
      label: "Image purpose",
      options: [
        { label: "Informative", value: false },
        { label: "Decorative", value: true },
      ],
    },
    loading: {
      type: "select",
      label: "Loading priority",
      options: [
        { label: "Lazy (below the fold)", value: "lazy" },
        { label: "Eager (hero / above the fold)", value: "eager" },
      ],
    },
    sizes: {
      type: "text",
      label: "Responsive image sizes",
      placeholder: "(min-width: 1024px) 50vw, 100vw",
    },
    ...designFields,
  },
  renderFields: renderDesignFields,
  inline: true,
  defaultProps: {
    data: imageDefaultProps.data,
    decorative: false,
    loading: "lazy",
    layout: { width: "100%", height: "auto", display: "block" },
    surface: {
      objectFit: "cover",
      borderRadius: "var(--ve-image-border-radius)",
    },
  },
  render: ({
    data,
    binding,
    altText,
    decorative,
    loading,
    sizes,
    puck,
    ...design
  }) => {
    const document = useDocument();
    const { i18n } = useTranslation();
    const image = resolveComponentData(
      useItemValue(binding, data.image),
      i18n.language,
      document
    );
    const src = getImageUrl(image, i18n.language);
    const alt = altText
      ? resolveComponentData(altText, i18n.language, document, {
          output: "plainText",
        })
      : undefined;
    const normalizedImage =
      image && isLocalizedAssetImage(image)
        ? resolveLocalizedAssetImage(image, i18n.language)
        : image;
    const sourceImage =
      normalizedImage && "image" in normalizedImage
        ? normalizedImage.image
        : normalizedImage;
    const fallbackAlt = getImageAltText(sourceImage, i18n.language, document);
    const resolvedAlt = decorative ? "" : alt || fallbackAlt || "";
    const href = safeLink(
      resolveComponentData(data.link ?? "", i18n.language, document)
    );
    const thumbnails =
      sourceImage &&
      "thumbnails" in sourceImage &&
      Array.isArray(sourceImage.thumbnails)
        ? sourceImage.thumbnails
        : [];
    const candidates = [...thumbnails, sourceImage].filter(
      (candidate) =>
        candidate &&
        typeof candidate.url === "string" &&
        typeof candidate.width === "number" &&
        candidate.width > 0
    );
    const sources = Array.from(
      new Map<number, string>(
        candidates.map(
          (candidate) => [candidate.width, candidate.url] as [number, string]
        )
      )
    ).sort(([left], [right]) => left - right);
    const srcSet =
      sources.length > 1
        ? sources.map(([width, url]) => `${url} ${width}w`).join(", ")
        : undefined;
    if (!src)
      return puck.isEditing ? (
        <DesignElement
          elementRef={puck.dragRef}
          design={design}
          style={{ padding: 24, background: "#f1f5f9" }}
        >
          Choose an image
        </DesignElement>
      ) : (
        <></>
      );
    const linked = !!href && !decorative;
    const picture = (
      <DesignElement
        elementRef={linked ? undefined : puck.dragRef}
        as="img"
        design={linked ? { layout: { width: "100%", height: "100%" } } : design}
        style={
          linked
            ? {
                objectFit: "inherit",
                objectPosition: "inherit",
                borderRadius: "inherit",
              }
            : undefined
        }
        isEditing={puck.isEditing}
        {...{
          src,
          srcSet,
          sizes: srcSet ? sizes || "100vw" : undefined,
          alt: resolvedAlt,
          "aria-hidden": decorative && !puck.isEditing ? true : undefined,
          "aria-label":
            design.attributes?.ariaLabel ||
            (puck.isEditing && !linked ? resolvedAlt || "Image" : undefined),
          width: sourceImage?.width,
          height: sourceImage?.height,
          loading,
          decoding: "async",
          fetchpriority: loading === "eager" ? "high" : undefined,
        }}
      />
    );
    return linked ? (
      <DesignElement
        as="a"
        className="sl-linked-image"
        design={design}
        elementRef={puck.dragRef}
        isEditing={puck.isEditing}
        {...{ href }}
        onClick={puck.isEditing ? (event) => event.preventDefault() : undefined}
      >
        {picture}
      </DesignElement>
    ) : (
      picture
    );
  },
};

export const config: SectionConfig = {
  id: "Image",
  displayName: "Image",
  description:
    "Configurable image with responsive styling and theme variable support.",
  pageSetTypes: ["ENTITY", "DIRECTORY", "LOCATOR"],
  category: "Content",
};
