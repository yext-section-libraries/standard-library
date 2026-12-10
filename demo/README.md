# Services layout demo

Use the demo to make a brand layout from a public website. Open the layout in Visual Editor. Use **Adapt page to intent** to make a page for a different visitor need. The editor can reuse saved sections and save new sections.

The app uses Standard Library `config-9001` and the Visual Editor package in its lockfile. Draft layouts, theme edits, and saved sections stay in the tester's browser for that job. A tester can open a job only with the employee account that started it.

## Test with the Chipotle fixture

Use Node.js 22. Run these commands from the repository root.

```sh
npm ci
npm run build:demo
DEMO_MODE=local npm run start:demo
```

Open [the local demo](http://127.0.0.1:8080/). Enter `https://www.chipotle.com/` and `Chipotle`. Select **Generate layout**, then **Open Visual Editor**. The local app uses the included Chipotle layout and sample location data. It does not contact the source website.

Run the demo tests with `npm run test:demo`. Run the brand generation tests with `npm run test:generate-brand`.

## Deploy the app with employee access

1. In the hosting platform, add a repository-backed app and select the demo branch. Use the root Dockerfile. It builds the `app` target by default. Set the health check to `GET /healthz`.
2. Enable employee access. Add the tester group in the hosting platform. Set `DEMO_PUBLIC_ORIGIN` to the full app origin with no trailing slash. Set `DEMO_IAP_AUDIENCE` to the audience for the app's signed Google IAP assertion. Get this value from the hosting platform when the app does not show it.
3. In the app environment settings, add `OPENAI_API_KEY` as a runtime secret. Use a project key with a budget for the pilot. The app sends requests to the OpenAI Responses API. It uses `gpt-6-luna` by default. Set `OPENAI_EDITOR_MODEL` if the project uses a different model.
4. Add the approved Visual Editor generation prompt bundle as the runtime secret `DEMO_GENERATION_PROMPTS`. Its format is Base64 text from GZIP-compressed JSON. Store the prompt bundle in the deployment environment.
5. Set `DEMO_ENABLE_FIXTURE=1` for a private test. Open `/jobs/00000000-0000-4000-8000-000000000001/editor` at the app origin. Check the layout, theme, saved sections, and **Adapt page to intent**. Remove this setting after the test.

## Set up website capture

Set up the two workers with the hosting platform team. Build both images from the same commit as the app. Use Linux AMD64.

| Worker   | Image target and command                               | Settings                                                                                                                                                           |
| -------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Capture  | `capture` with the default command                     | One task, zero retries, eight-minute task timeout, separate service identity with no cloud resource access.                                                        |
| Generate | `app` with `node --import tsx demo/worker.ts generate` | One task, zero retries, 35-minute task timeout. Add `OPENAI_API_KEY` from Secret Manager. It uses `gpt-6.2-sol` by default. Set `OPENAI_BRAND_MODEL` if necessary. |

1. Enable app storage or use a dedicated private Cloud Storage bucket. Set the bucket to remove job objects after the pilot retention period. The web service and signing identity need object read and write access, including replacement. Use `roles/storage.objectUser` on the dedicated bucket. The workers use job-specific signed URLs.
2. Enable the Cloud Run and IAM Service Account Credentials APIs. Give the web service identity `run.jobs.runWithOverrides` on the two jobs and `run.operations.get` where the operations run. Give it `iam.serviceAccounts.signBlob` on the signing identity. Do not grant these permissions to the capture worker.
3. Isolate outbound traffic from the capture worker. Verify that Playwright and Designlang can load public pages. Verify that the worker cannot connect to private and reserved network addresses or the cloud metadata service. Check direct requests, redirects, and page resources. DNS changes must not give the worker access to blocked addresses. Use the same network policy for both browsers. Verify the Playwright Chromium sandbox in the deployed capture image.
4. After those checks pass, set `CAPTURE_EGRESS_ENFORCED=1` on the capture job. Set `DEMO_CAPTURE_ISOLATED=1` on the app. Capture stays disabled until both settings are in place. If the hosting project cannot run the capture image with the required network restrictions, keep capture disabled and arrange a supported worker environment with the platform team.
5. Set the app environment variables below. Keep `DEMO_MODE` unset in the hosted app. Set a service request timeout of at least six minutes for streaming intent requests. Use one app instance for the pilot so the in-memory intent request limits apply to all testers.

| App variable              | Value                                                                                                                                    |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `DEMO_STORAGE_BUCKET`     | The dedicated bucket name without a `gs://` prefix.                                                                                      |
| `DEMO_CAPTURE_JOB`        | `projects/PROJECT/locations/REGION/jobs/CAPTURE_JOB`                                                                                     |
| `DEMO_GENERATE_JOB`       | `projects/PROJECT/locations/REGION/jobs/GENERATE_JOB`                                                                                    |
| `DEMO_SIGNER_EMAIL`       | The email address of the service account that signs the artifact URLs.                                                                   |
| `DEMO_JOB_CONTAINER_NAME` | Set only if the two job definitions require the same explicit container name for an override.                                            |
| `DEMO_ALLOWED_EMAILS`     | Optional list of employee email addresses, with commas between addresses. Use the hosting platform access controls for the tester group. |

See [Cloud Run direct VPC egress](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc) and the [Cloud Run container runtime contract](https://docs.cloud.google.com/run/docs/container-contract) when setting up the capture worker.

## Check before sharing the demo URL

1. Sign in as a tester. Submit a public location page and the brand name. Confirm that the job moves through capture and generation and opens in Visual Editor. Close and reopen the tab during generation to check that the job continues.
2. Check that the layout and theme use the captured brand style. Open the saved sections drawer. Confirm that the starter sections have readable names.
3. Select **Adapt page to intent**. Request a page for someone who has an appointment and needs to plan their branch visit. Include preparation, branch arrival, and an option to reschedule. Check that the editor reuses a relevant section and saves new sections with names. Reload the editor and check that drafts and new sections are still available.
4. Sign in with a second tester account in a separate browser profile. Confirm that it cannot open the first tester's job. Start a second job and check that its drafts and saved sections are separate.
5. Share the app's home URL after these checks pass. Source pages that require sign-in or block browser capture can fail. Use public pages only. The sample entity fields do not use a live Knowledge Graph.
