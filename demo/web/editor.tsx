import "@yext/visual-editor/editor.css";
import "../../src/index.css";
import { LocalEditorShell } from "@yext/visual-editor";
import { useMemo, type ReactElement } from "react";
import { migrationRegistry } from "../../src/library/migrations/registry.ts";
import tailwindConfig from "../../tailwind.config.ts";
import { sectionLibraryConfig } from "virtual:hosted-section-library-config";
import { translationLoaders } from "virtual:section-library-i18n";

export default function HostedEditor({
  jobId,
}: {
  jobId: string;
}): ReactElement {
  const componentRegistry = useMemo(
    () => ({ [jobId]: sectionLibraryConfig }),
    [jobId]
  );
  const routePath = `/jobs/${encodeURIComponent(jobId)}/editor`;
  return (
    <LocalEditorShell
      apiBasePath={`/api${routePath}`}
      routePath={routePath}
      componentRegistry={componentRegistry}
      tailwindConfig={tailwindConfig}
      sectionLibraryMigrationRegistry={migrationRegistry}
      translationLoaders={translationLoaders}
      chatEnabled
    />
  );
}
