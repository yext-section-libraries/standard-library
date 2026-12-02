---
name: generate-visual-editor-theme
description: Generate a complete Yext Visual Editor Theme Data JSON payload from a website using the Designlang brand guidelines HTML.
---

# Generate a Visual Editor theme

1. Use the user’s source URL and a lowercase, hyphenated brand name. Use the requested output directory, or `.artifact-output/<brand>/` in the workspace. Run the Designlang brand command.

   ```bash
   npx designlang brand "$source_url" --name "$brand" --format html --out "$output_dir"
   ```

   Check the reported file path. If Designlang writes `<brand>.html`, rename it to `<brand>.brand.html`.

2. Read `<brand>.brand.html`. Use its color, typography, spacing, shape, and component sections to map observed styles to the editor’s semantic roles. Take the field list and allowed values from the target editor version’s `themeFields` registry. It lives in `packages/visual-editor/src/internal/theme/themeFields.ts` in the Visual Editor source. In an installed `@yext/visual-editor` package, search `dist` for `colorFocusRing` to locate the bundled definitions. The **Set Theme Data** dialog also shows the resolved JSON for the target theme.

3. Write `<brand>-theme.json` beside the HTML as a flat Theme Data object. Start with the registry defaults so every field is explicit, then replace them with values supported by the guide. Use the closest observed value or a suitable editor default for fields the guide does not cover. Check foreground and background pairs for legibility, and use the brand’s desktop and mobile values where available.

4. Validate the saved JSON directly against `themeFields`. Set `theme_fields_ts` to the absolute path to `themeFields.ts` in a local Visual Editor source checkout matching the target version, and `theme_json` to the saved payload path. Run this from the section-library root, where `tsx` is installed.

   ```bash
   node --import tsx --input-type=module - "$theme_fields_ts" "$theme_json" <<'NODE'
   import { readFileSync } from "node:fs";
   import { pathToFileURL } from "node:url";

   const [, , registryPath, payloadPath] = process.argv;
   const { themeFields } = await import(pathToFileURL(registryPath).href);
   const payload = JSON.parse(readFileSync(payloadPath, "utf8"));
   if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
     throw new Error("Expected a flat theme JSON object");
   }

   const errors = [];
   for (const key of Object.keys(payload)) {
     if (!Object.hasOwn(themeFields, key)) errors.push(`Unknown field: ${key}`);
   }
   for (const [key, field] of Object.entries(themeFields)) {
     const value = payload[key];
     if (!Object.hasOwn(payload, key)) {
       errors.push(`Missing field: ${key}`);
     } else if (field.type === "number") {
       if (!Number.isFinite(value)) errors.push(`Expected a finite number: ${key}`);
     } else if (typeof value !== "string" || !value.trim()) {
       errors.push(`Expected a nonempty string: ${key}`);
     } else if (field.type === "select" && !field.options.some(option => option.value === value)) {
       errors.push(`Invalid option for ${key}: ${value}`);
     }
   }

   if (errors.length) {
     console.error(errors.join("\n"));
     process.exitCode = 1;
   } else {
     console.log(`Validated ${Object.keys(themeFields).length} theme fields`);
   }
   NODE
   ```

   Fix any reported issues and rerun until the command exits successfully. The check mirrors **Set Theme Data** value checks for registered fields and also requires every field to be present.

5. Return the absolute paths to `<brand>.brand.html` and `<brand>-theme.json`, with any significant fallback choices or validation limitations.
