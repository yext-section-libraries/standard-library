import type { MigrationRegistry } from "@yext/visual-editor";
import { photoGalleryColumns } from "./0001_photo_gallery_columns.ts";
import { renameHoursStatus } from "./0002_rename_hours_status.ts";
import { gridColumnAlignment } from "./0003_grid_column_alignment.ts";
import { headerMenuIds } from "./0004_header_menu_ids.ts";
import { composableSections } from "./0005_composable_sections.ts";
import { designDefaults } from "./0006_design_defaults.ts";
import { textInheritance } from "./0007_text_inheritance.ts";
import { pageStructure } from "./0008_page_structure.ts";
import { addLocatorAutoSearch } from "./0009_locator_auto_search.ts";

export const migrationRegistry: MigrationRegistry = [
  photoGalleryColumns,
  renameHoursStatus,
  gridColumnAlignment,
  headerMenuIds,
  composableSections,
  // On main, version 5 added locator auto-search. Those layouts still need composition.
  { ...composableSections, ...designDefaults },
  textInheritance,
  pageStructure,
  addLocatorAutoSearch,
];
