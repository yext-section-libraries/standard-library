import { type SurfaceValue } from "@yext/visual-editor/section-library-support";
import React from "react";
import { FieldLabel, PuckComponent, Slot } from "@puckeditor/core";
import {
  entityFieldZodSchema,
  translatableStringZodSchema,
  ThemeColor,
  ThemeOptions,
  msg,
  pt,
  CardContextProvider,
  isDirectoryGrid,
  sortAlphabetically,
  StreamDocument,
  resolveDirectoryListChildren,
  useThemeValue,
  useDocument,
  useTemplateMetadata,
  Tooltip,
  TooltipArrow,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
  YextAutoField,
  createSlottedItemSource,
  resolveComponentData,
  YextComponentConfig,
  type YextCustomFieldRenderProps,
  type YextFieldDefinition,
  YextFields,
} from "@yext/visual-editor/section-library-support";
import { Body } from "../atoms/body.tsx";
import { MaybeLink } from "../atoms/maybeLink.tsx";
import { PageSection } from "../atoms/pageSection.tsx";
import {
  createDefaultLinkOverrideFieldValue,
  defaultDirectoryCardSlotData,
  DirectoryCardProps,
} from "./DirectoryCard.tsx";
import {
  createDirectoryChildReference,
  DirectoryChildrenProvider,
  getSortedDirectoryChildren,
} from "./directoryChildReference.tsx";
import { FaInfoCircle } from "react-icons/fa";
import type { DirectoryStyles } from "./Directory.tsx";
import { z } from "zod";

export type DirectoryGridProps = {
  data: typeof directoryCardsSource.value;
  styles: {
    backgroundColor?: SurfaceValue;
  };
  /** @internal */
  manualSlots?: {
    CardSlot: Slot;
  };
  slots: {
    CardSlot: Slot;
  };
};

const DirectoryFieldTooltip = () => {
  const templateMetadata = useTemplateMetadata();
  return (
    <TooltipProvider delayDuration={0}>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            className="ve-flex ve-h-4 ve-w-4 ve-items-center ve-justify-center ve-text-gray-500 hover:ve-text-gray-700"
          >
            <FaInfoCircle className="ve-h-4 ve-w-4" />
          </button>
        </TooltipTrigger>
        <TooltipContent className="ve-max-w-[260px] ve-text-left">
          {pt(
            "linkOverrideDirectoryTooltip",
            "Use a custom URL path for each card's title link. If the value is empty, the generated directory URL will be used.",
            {
              entityType: templateMetadata.entityTypeDisplayName,
            }
          )}
          <TooltipArrow fill="ve-bg-popover" />
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
};

const linkOverrideSchema = entityFieldZodSchema(
  translatableStringZodSchema
).extend({
  enabled: z.boolean(),
  normalizeLink: z.boolean(),
});

const linkOverrideField: YextFieldDefinition<
  DirectoryCardProps["data"]["linkOverride"]
> = {
  generation: { schema: linkOverrideSchema.optional() },
  type: "custom",
  render: ({
    value,
    onChange,
  }: YextCustomFieldRenderProps<
    DirectoryCardProps["data"]["linkOverride"]
  >) => {
    const enabled = value?.enabled ?? false;
    const normalizeLink = value?.normalizeLink ?? false;
    const label = pt("fields.overrideLink", "Override Link");

    return (
      <FieldLabel label={label} icon={<DirectoryFieldTooltip />}>
        <div className="ve-flex ve-flex-col ve-gap-3">
          <YextAutoField
            field={{
              type: "radio",
              options: [
                { label: pt("fields.options.yes", "Yes"), value: true },
                { label: pt("fields.options.no", "No"), value: false },
              ],
            }}
            value={enabled}
            onChange={(nextEnabled) =>
              onChange({
                ...createDefaultLinkOverrideFieldValue(),
                ...value,
                enabled: nextEnabled,
              })
            }
          />
          {enabled && (
            <>
              <YextAutoField
                field={{
                  type: "entityField",
                  label: msg("fields.linkPath", "Link Path"),
                  filter: {
                    types: ["type.string"],
                  },
                  showApplyAllOption: true,
                }}
                value={value}
                onChange={(nextValue) =>
                  onChange({
                    ...nextValue,
                    enabled: true,
                  })
                }
              />
              <FieldLabel label={pt("fields.normalizeLink", "Normalize Link")}>
                <YextAutoField
                  field={{
                    type: "radio",
                    options: [
                      { label: pt("fields.options.yes", "Yes"), value: true },
                      { label: pt("fields.options.no", "No"), value: false },
                    ],
                  }}
                  value={normalizeLink}
                  onChange={(nextNormalizeLink) =>
                    onChange({
                      ...value,
                      normalizeLink: nextNormalizeLink,
                    })
                  }
                />
              </FieldLabel>
            </>
          )}
        </div>
      </FieldLabel>
    );
  },
};

const directoryCardsSource = createSlottedItemSource<
  DirectoryCardProps["data"],
  DirectoryCardProps
>({
  label: msg("components.directoryChildren", "Directory Children"),
  itemLabel: "Directory Card",
  cardName: "DirectoryCard",
  defaultItemProps: () =>
    defaultDirectoryCardSlotData("DirectoryCard", 0).props,
  mappingFields: {
    cardTitle: {
      type: "entityField",
      label: msg("fields.name", "Name"),
      filter: {
        types: ["type.string"],
      },
    },
    linkOverride: linkOverrideField,
    showAddress: {
      type: "radio",
      label: msg("fields.showAddress", "Show Address"),
      options: ThemeOptions.SHOW_HIDE,
    },
    showHoursStatus: {
      type: "radio",
      label: msg("fields.showHoursStatus", "Show Hours Status"),
      options: ThemeOptions.SHOW_HIDE,
    },
    showPhoneNumber: {
      type: "radio",
      label: msg("fields.showPhone", "Show Phone"),
      options: ThemeOptions.SHOW_HIDE,
    },
  },
});

// The linked entity slot helper allows field selection and constant values
// however the directory should be locked to the dm_directoryChildren field.
const getNormalizedDirectoryGridData = (
  value: typeof directoryCardsSource.value | undefined
): typeof directoryCardsSource.value => ({
  ...directoryCardsSource.defaultValue,
  ...value,
  field: "dm_directoryChildren",
  constantValueEnabled: false,
  constantValue: [],
  mappings: {
    ...directoryCardsSource.defaultValue.mappings!,
    ...value?.mappings,
    cardTitle: {
      ...directoryCardsSource.defaultValue.mappings!.cardTitle,
      ...value?.mappings?.cardTitle,
      field: value?.mappings?.cardTitle?.field || "name",
    },
    linkOverride: {
      ...createDefaultLinkOverrideFieldValue(),
      ...value?.mappings?.linkOverride,
    },
    showAddress: value?.mappings?.showAddress ?? true,
    showHoursStatus: value?.mappings?.showHoursStatus ?? true,
    showPhoneNumber: value?.mappings?.showPhoneNumber ?? true,
  },
});

export const DirectoryList = ({
  includeCount = false,
  streamDocument,
  directoryChildren,
  relativePrefixToRoot,
  backgroundColor,
  linkColor,
  textTransform = "default",
}: {
  streamDocument: StreamDocument;
  includeCount?: boolean;
  directoryChildren: {
    id: string;
    name: string;
    slug: string;
    meta?: {
      entityType?: {
        id: "dm_country" | "dm_region" | "dm_city";
      };
    };
    dm_addressCountryDisplayName?: string;
    dm_addressRegionDisplayName?: string;
    dm_baseEntityCount?: string;
  }[];
  relativePrefixToRoot: string;
  backgroundColor?: SurfaceValue;
  linkColor?: ThemeColor;
  textTransform?: DirectoryStyles["textTransform"];
}) => {
  const sortedDirectoryChildren = sortAlphabetically(
    [...directoryChildren],
    "name"
  );
  const semanticTextTransform = useThemeValue(
    "--ve-link-text-transform",
    streamDocument
  );
  // Preserve explicitly saved casing from the old theme editor. A new semantic
  // setting supersedes the old theme key when both are present.
  let legacyTextTransform: string | undefined;
  try {
    const savedTheme = JSON.parse(streamDocument.__?.theme ?? "{}");
    if (savedTheme.linkTextTransform === undefined) {
      legacyTextTransform = savedTheme["--textTransform-link-textTransform"];
    }
  } catch {
    // Malformed legacy theme data follows the active semantic theme.
  }
  const linkTextTransformValue = (
    legacyTextTransform ??
    semanticTextTransform ??
    ""
  ).toLowerCase();
  const resolvedTextTransform =
    textTransform === "default"
      ? !linkTextTransformValue ||
        linkTextTransformValue === "none" ||
        linkTextTransformValue === "normal"
        ? "capitalize"
        : linkTextTransformValue
      : textTransform;

  return (
    <PageSection verticalPadding="sm" background={backgroundColor}>
      <ul className="grid lg:grid-cols-4 md:grid-cols-3 sm:grid-cols-2 grid-cols-1">
        {sortedDirectoryChildren.map((child, idx) => {
          const childSlug = resolveDirectoryListChildren(streamDocument, child);
          let label;
          switch (child?.meta?.entityType?.id) {
            case "dm_country":
              label = child.dm_addressCountryDisplayName ?? child.name;
              break;
            case "dm_region":
              label = child.dm_addressRegionDisplayName ?? child.name;
              break;
            case "dm_city":
              label = child.name;
              break;
            default:
              label = child.name;
          }

          return (
            <li key={idx}>
              <MaybeLink
                eventName={`child${idx}`}
                variant="directoryLink"
                color={linkColor}
                href={
                  relativePrefixToRoot
                    ? relativePrefixToRoot + childSlug
                    : childSlug
                }
              >
                <Body
                  style={{
                    textTransform:
                      resolvedTextTransform as React.CSSProperties["textTransform"],
                  }}
                >
                  {label}
                  {includeCount && child.dm_baseEntityCount != null
                    ? ` (${child.dm_baseEntityCount})`
                    : ""}
                </Body>
              </MaybeLink>
            </li>
          );
        })}
      </ul>
    </PageSection>
  );
};

const directoryGridFields: YextFields<DirectoryGridProps> = {
  data: {
    ...directoryCardsSource.field,
    generation: {
      required: false,
      instructions: "Omitted bindings use dm_directoryChildren.",
    },
    disableConstantValueToggle: true,
    fixedRepeatedField: "dm_directoryChildren",
    hideRequirementsTooltip: true,
  },
  styles: {
    type: "object",
    label: msg("fields.styles", "Styles"),
    objectFields: {
      backgroundColor: {
        generation: { required: false },
        type: "surface",
        label: msg("fields.backgroundColor", "Background Color"),
        allowInherit: false,
      },
    },
  },
  slots: {
    type: "object",
    objectFields: {
      CardSlot: {
        generation: {
          instructions:
            "Membership and order follow sorted directory children.",
        },
        type: "slot",
        allow: ["DirectoryCard"],
      },
    },
    visible: false,
  },
  manualSlots: {
    generation: { exclude: true },
    type: "object",
    objectFields: {
      CardSlot: { type: "slot", allow: [] },
    },
    visible: false,
  },
};

const DirectoryGridWrapper: PuckComponent<DirectoryGridProps> = (props) => {
  const { styles, slots } = props;
  const streamDocument = useDocument<StreamDocument>();
  const sortedDirectoryChildren = React.useMemo(
    () => getSortedDirectoryChildren(streamDocument.dm_directoryChildren),
    [streamDocument.dm_directoryChildren]
  );

  return (
    <DirectoryChildrenProvider directoryChildren={sortedDirectoryChildren}>
      <CardContextProvider>
        <PageSection
          verticalPadding="sm"
          background={styles.backgroundColor}
          className={"flex min-h-0 min-w-0 mx-auto"}
        >
          <slots.CardSlot
            className="flex min-h-0 min-w-0 mx-auto flex-col sm:grid sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-8"
            allow={[]}
            style={{ height: "auto" }}
          />
        </PageSection>
      </CardContextProvider>
    </DirectoryChildrenProvider>
  );
};

export const DirectoryGrid: YextComponentConfig<DirectoryGridProps> = {
  label: msg("components.directoryGrid", "Directory Grid"),
  fields: directoryGridFields,
  defaultProps: {
    ...directoryCardsSource.defaultWrapperProps,
    data: getNormalizedDirectoryGridData(directoryCardsSource.defaultValue),
    styles: {
      backgroundColor: "page",
    },
  },
  resolveData: (data, params) => {
    const streamDocument = params.metadata?.streamDocument;
    const normalizedData = getNormalizedDirectoryGridData(data.props.data);
    data = { ...data, props: { ...data.props, data: normalizedData } };

    if (
      Array.isArray(streamDocument?.dm_directoryChildren) &&
      streamDocument.dm_directoryChildren.length === 0
    ) {
      return {
        ...data,
        props: { ...data.props, slots: { ...data.props.slots, CardSlot: [] } },
      };
    }

    if (
      !streamDocument?.dm_directoryChildren ||
      !isDirectoryGrid(streamDocument.dm_directoryChildren)
    ) {
      return data;
    }

    const sortedDirectoryChildren = getSortedDirectoryChildren(
      streamDocument.dm_directoryChildren
    );
    const titleField = normalizedData.mappings?.cardTitle.constantValueEnabled
      ? ""
      : normalizedData.mappings?.cardTitle.field || "name";
    const titleItems = directoryCardsSource.resolveItems(normalizedData, {
      ...streamDocument,
      dm_directoryChildren: sortedDirectoryChildren,
    });
    const currentCards = data.props.slots?.CardSlot ?? [];
    const firstCardProps = currentCards[0]?.props;
    const usedCards = new Set<number>();
    const updatedCards = sortedDirectoryChildren.map((child, index) => {
      // Stable child ids keep customization attached to the same entity. Legacy
      // cards without references retain their positional/template behavior.
      const existingIndex = currentCards.findIndex((card, cardIndex) => {
        if (usedCards.has(cardIndex)) return false;
        const reference = card.props.parentData?.childRef;
        return reference?.childId
          ? reference.childId === child.id
          : (reference?.childIndex ?? cardIndex) === index;
      });
      if (existingIndex >= 0) usedCards.add(existingIndex);
      const card =
        existingIndex >= 0
          ? currentCards[existingIndex]
          : defaultDirectoryCardSlotData(
              `DirectoryCard-${crypto.randomUUID()}`,
              index,
              undefined,
              firstCardProps?.styles,
              firstCardProps?.slots
            );
      const cardTitle =
        titleItems[index]?.cardTitle !== undefined
          ? resolveComponentData(
              titleItems[index].cardTitle,
              streamDocument.locale || "en",
              streamDocument,
              { output: "plainText" }
            )
          : "[[name]]";
      const cardSlots = (card.props.slots ?? {}) as Partial<
        DirectoryCardProps["slots"]
      >;

      return {
        ...card,
        props: {
          ...card.props,
          index,
          parentData: { childRef: createDirectoryChildReference(child, index) },
          field: titleField,
          data: {
            ...card.props.data,
            cardTitle,
            linkOverride: normalizedData.mappings?.linkOverride,
            showAddress: normalizedData.mappings?.showAddress,
            showHoursStatus: normalizedData.mappings?.showHoursStatus,
            showPhoneNumber: normalizedData.mappings?.showPhoneNumber,
          },
          slots: {
            ...cardSlots,
            HeadingSlot: (cardSlots.HeadingSlot ?? []).map(
              (headingSlot, headingIndex) =>
                headingIndex === 0
                  ? {
                      ...headingSlot,
                      props: {
                        ...headingSlot.props,
                        parentData: {
                          field: titleField,
                          text: cardTitle,
                        },
                      },
                    }
                  : headingSlot
            ),
          },
        },
      };
    });

    return {
      ...data,
      props: {
        ...data.props,
        data: normalizedData,
        slots: {
          ...data.props.slots,
          CardSlot: updatedCards,
        },
      },
    };
  },
  render: (props) => <DirectoryGridWrapper {...props} />,
};
