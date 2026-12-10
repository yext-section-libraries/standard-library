import react from "@vitejs/plugin-react";
import { yextVisualEditorPlugin } from "@yext/visual-editor/plugin";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

/** Load the job theme in the pinned editor build and give each job its own theme draft. */
function hostedEditorTheme(): Plugin {
  const patched = new Set<string>();
  return {
    name: "hosted-editor-theme",
    apply: "build",
    enforce: "pre",
    transform(code, id) {
      const file = id.split("/node_modules/@yext/visual-editor/dist/")[1];
      if (file === "visual-editor.css") {
        // The browser rejects the editor chunk if the optional font stylesheet fails to load.
        return {
          code: code.replace(
            /@import\s*"https:\/\/cdn\.puck\.run\/editor\/inter\.css";/,
            ""
          ),
          map: null,
        };
      }
      let replacements: Array<[string, string]>;
      if (file === "visual-editor.js") {
        replacements = [
          ['themeScopeKey: "local-editor",', "themeScopeKey: e,"],
          [
            "layoutData: o ?? wI(e) ?? yI,\n    themeData: a",
            "layoutData: o ?? wI(e) ?? yI,\n    themeData: a ?? readJobTheme(t)",
          ],
        ];
      } else if (
        file &&
        /^SectionLibraryVisualEditorProvider-[\w-]+\.js$/.test(file)
      ) {
        replacements = [
          ["), g(!0), y({}), b(!0);", "), g(!0), y(readJobTheme(t)), b(!0);"],
        ];
      } else {
        return;
      }
      for (const [original, replacement] of replacements) {
        if (code.split(original).length !== 2) {
          this.error(
            `Review the hosted theme patch for Visual Editor ${file}.`
          );
        }
        code = code.replace(original, replacement);
      }
      patched.add(file);
      return {
        code: `import { readJobTheme } from "virtual:hosted-job-theme";\n${code}`,
        map: null,
      };
    },
    buildEnd(error) {
      if (!error && patched.size !== 2) {
        this.error("The hosted theme patch must apply to both editor modules.");
      }
    },
  };
}

export default defineConfig({
  root: fileURLToPath(new URL("./web", import.meta.url)),
  build: {
    outDir: fileURLToPath(new URL("./dist", import.meta.url)),
    emptyOutDir: true,
  },
  define: { __VISUAL_EDITOR_TEST__: "false" },
  plugins: [react(), yextVisualEditorPlugin(), hostedEditorTheme()],
  resolve: {
    alias: {
      "virtual:hosted-job-theme": fileURLToPath(
        new URL("./web/jobTheme.ts", import.meta.url)
      ),
      "virtual:hosted-section-library-config": fileURLToPath(
        new URL(
          "../src/library/.generated/libraryConfig-yext-standard-library.tsx",
          import.meta.url
        )
      ),
      "virtual:section-library-i18n": fileURLToPath(
        new URL("../src/library/.generated/i18n.ts", import.meta.url)
      ),
    },
  },
});
