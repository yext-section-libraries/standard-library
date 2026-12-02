import type { Plugin } from "@puckeditor/core";
import { blockSearchPlugin, inspectorSessionPlugin } from "@yext/visual-editor";

export const localEditorPlugins: Plugin[] = [
  inspectorSessionPlugin,
  blockSearchPlugin,
];
