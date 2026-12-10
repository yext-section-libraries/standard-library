import {
  lazy,
  Suspense,
  useEffect,
  useState,
  type FormEvent,
  type ReactElement,
} from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const HostedEditor = lazy(() => import("./editor.tsx"));

type JobStatus = "queued" | "capturing" | "generating" | "ready" | "failed";
type Job = {
  id: string;
  status: JobStatus;
  brandName: string;
  url: string;
  error?: string;
};

const jobStatus: Record<JobStatus, string> = {
  queued: "Waiting to start",
  capturing: "Capturing the source website",
  generating: "Generating the layout",
  ready: "Ready to open",
  failed: "Generation failed",
};

async function readResponse<Result>(response: Response): Promise<Result> {
  const body = await response.json().catch(() => undefined);
  if (!response.ok || !body) {
    throw new Error(
      typeof body?.error === "string"
        ? body.error
        : "The service did not return a result. Try again."
    );
  }
  return body as Result;
}

function CreateJob(): ReactElement {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: values.get("url"),
          brandName: values.get("brandName"),
        }),
      });
      const job = await readResponse<Pick<Job, "id">>(response);
      window.location.assign(`/jobs/${encodeURIComponent(job.id)}`);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Cannot start generation."
      );
      setPending(false);
    }
  }

  return (
    <main className="demo-app">
      <section className="demo-card">
        <h1>Generate a brand layout</h1>
        <p className="demo-description">
          Enter a public website to generate a layout you can edit in Visual
          Editor.
        </p>
        <form className="demo-form" onSubmit={submit}>
          <div className="demo-field">
            <label htmlFor="demo-url">Website URL</label>
            <input
              id="demo-url"
              name="url"
              type="url"
              autoComplete="url"
              placeholder="https://www.example.com"
              required
              maxLength={2048}
              disabled={pending}
            />
          </div>
          <div className="demo-field">
            <label htmlFor="demo-brand">Brand name</label>
            <input
              id="demo-brand"
              name="brandName"
              autoComplete="organization"
              required
              maxLength={80}
              disabled={pending}
            />
          </div>
          {error && (
            <p role="alert" className="demo-error">
              {error}
            </p>
          )}
          <button className="demo-button" type="submit" disabled={pending}>
            {pending ? "Starting generation…" : "Generate layout"}
          </button>
        </form>
      </section>
    </main>
  );
}

function JobPage({
  jobId,
  openEditor,
}: {
  jobId: string;
  openEditor: boolean;
}): ReactElement {
  const [job, setJob] = useState<Job>();
  const [error, setError] = useState("");
  const jobPath = `/jobs/${encodeURIComponent(jobId)}`;

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    const check = async (): Promise<void> => {
      try {
        const response = await fetch(`/api${jobPath}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        const current = await readResponse<Job>(response);
        if (controller.signal.aborted) {
          return;
        }
        setJob(current);
        setError("");
        if (current.status !== "ready" && current.status !== "failed") {
          timer = setTimeout((): void => {
            void check();
          }, 1500);
        }
      } catch (cause) {
        if (!controller.signal.aborted) {
          setError(
            cause instanceof Error
              ? cause.message
              : "Cannot read generation status."
          );
        }
      }
    };

    void check();
    return (): void => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [jobPath]);

  if (openEditor && job?.status === "ready") {
    return (
      <>
        <nav className="demo-editor-nav" aria-label="Demo">
          <a href={jobPath}>Generation result</a>
          <span>{job.brandName}</span>
          <a href="/">New layout</a>
        </nav>
        <Suspense
          fallback={
            <p className="demo-app" role="status">
              Opening Visual Editor…
            </p>
          }
        >
          <HostedEditor jobId={jobId} />
        </Suspense>
      </>
    );
  }

  return (
    <main className="demo-app">
      <section className="demo-card">
        <a className="demo-back" href="/">
          New layout
        </a>
        <h1>{job?.brandName ?? "Layout generation"}</h1>
        {job && <p className="demo-description demo-source">{job.url}</p>}
        {error ? (
          <>
            <p role="alert" className="demo-error">
              {error}
            </p>
            <button
              className="demo-button"
              onClick={(): void => window.location.reload()}
            >
              Check again
            </button>
          </>
        ) : (
          <div className="demo-status" role="status" aria-live="polite">
            <strong>
              {job ? jobStatus[job.status] : "Loading generation status…"}
            </strong>
            {job?.status === "failed" && (
              <p className="demo-error">
                {job.error ?? "The layout could not be generated."}
              </p>
            )}
            {job && job.status !== "failed" && job.status !== "ready" && (
              <p className="demo-description">
                You can return to this link to check the result.
              </p>
            )}
          </div>
        )}
        {job?.status === "ready" && (
          <a className="demo-button" href={`${jobPath}/editor`}>
            Open in editor
          </a>
        )}
        {job?.status === "failed" && (
          <a className="demo-button" href="/">
            Try another website
          </a>
        )}
      </section>
    </main>
  );
}

const match = /^\/jobs\/([a-zA-Z0-9_-]+)(\/editor)?\/?$/.exec(
  window.location.pathname
);
createRoot(document.getElementById("root")!).render(
  match ? (
    <JobPage jobId={match[1]} openEditor={Boolean(match[2])} />
  ) : (
    <CreateJob />
  )
);
