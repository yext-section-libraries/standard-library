import { createHash } from "node:crypto";

export type CloudStage = "capture" | "generate";
type OperationStatus = "running" | "succeeded" | "failed";
type CloudOptions = {
  bucket: string;
  captureJob: string;
  generateJob: string;
  signerEmail: string;
  containerName?: string;
};
type StoredObject<T> = { value: T; generation: string };

const metadataTokenUrl =
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
const storageOrigin = "https://storage.googleapis.com";
const jobNamePattern = /^projects\/[\w-]+\/locations\/[\w-]+\/jobs\/[\w-]+$/;
const operationNamePattern =
  /^projects\/[\w-]+\/locations\/[\w-]+\/operations\/[\w-]+$/;

function encode(value: string): string {
  return encodeURIComponent(value).replace(
    /[!'()*]/g,
    (character): string =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/** Uses the service account of the web service for Google Cloud API requests. */
export function createCloud(
  options: CloudOptions,
  request: typeof fetch = fetch
) {
  if (
    !/^[a-z0-9][a-z0-9._-]+[a-z0-9]$/.test(options.bucket) ||
    !jobNamePattern.test(options.captureJob) ||
    !jobNamePattern.test(options.generateJob) ||
    options.captureJob === options.generateJob ||
    !/^[\w.%-]+@[\w.-]+\.gserviceaccount\.com$/.test(options.signerEmail)
  ) {
    throw new Error("The demo has invalid Google Cloud settings.");
  }

  let token: { value: string; expiresAt: number } | undefined;

  async function google(
    url: string,
    init: RequestInit = {}
  ): Promise<Response> {
    if (!token || token.expiresAt < Date.now() + 60_000) {
      const response = await request(metadataTokenUrl, {
        headers: { "Metadata-Flavor": "Google" },
        redirect: "error",
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) {
        throw new Error(
          `Google Cloud credentials are unavailable (${response.status}).`
        );
      }
      const data = (await response.json()) as {
        access_token: string;
        expires_in: number;
      };
      token = {
        value: data.access_token,
        expiresAt: Date.now() + data.expires_in * 1000,
      };
    }
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token.value}`);
    return request(url, {
      ...init,
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(10_000),
    });
  }

  function objectPath(key: string): string {
    return `/${options.bucket}/${key.split("/").map(encode).join("/")}`;
  }

  return {
    async read<T>(
      key: string,
      maxBytes = 32 * 1024
    ): Promise<StoredObject<T> | null> {
      const response = await google(`${storageOrigin}${objectPath(key)}`);
      if (response.status === 404) {
        return null;
      }
      const generation = response.headers.get("x-goog-generation");
      if (!response.ok || !generation || !response.body) {
        throw new Error(`Could not read a demo object (${response.status}).`);
      }
      const reader = response.body.getReader();
      const chunks: Buffer[] = [];
      let bytes = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        bytes += value.byteLength;
        if (bytes > maxBytes) {
          await reader.cancel();
          throw new Error("The demo object is too large.");
        }
        chunks.push(Buffer.from(value));
      }
      return {
        value: JSON.parse(Buffer.concat(chunks).toString()) as T,
        generation,
      };
    },

    async write<T>(
      key: string,
      value: T,
      generation: string
    ): Promise<boolean> {
      const response = await google(`${storageOrigin}${objectPath(key)}`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          "x-goog-if-generation-match": generation,
        },
        body: JSON.stringify(value),
      });
      if (response.status === 412) {
        return false;
      }
      if (!response.ok) {
        throw new Error(`Could not save a demo object (${response.status}).`);
      }
      return true;
    },

    async exists(key: string): Promise<boolean> {
      const response = await google(`${storageOrigin}${objectPath(key)}`, {
        method: "HEAD",
      });
      if (response.status === 404) {
        return false;
      }
      if (!response.ok) {
        throw new Error(`Could not check a demo object (${response.status}).`);
      }
      return true;
    },

    /** Signs access to one private object and one HTTP method for 45 minutes. */
    async sign(key: string, method: "GET" | "PUT"): Promise<string> {
      const host = new URL(storageOrigin).hostname;
      const path = objectPath(key);
      const date = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
      const scope = `${date.slice(0, 8)}/auto/storage/goog4_request`;
      const algorithm = "GOOG4-RSA-SHA256";
      const query = [
        `X-Goog-Algorithm=${algorithm}`,
        `X-Goog-Credential=${encode(`${options.signerEmail}/${scope}`)}`,
        `X-Goog-Date=${date}`,
        "X-Goog-Expires=2700",
        "X-Goog-SignedHeaders=host",
      ].join("&");
      const canonical = [
        method,
        path,
        query,
        `host:${host}\n`,
        "host",
        "UNSIGNED-PAYLOAD",
      ].join("\n");
      const toSign = [
        algorithm,
        date,
        scope,
        createHash("sha256").update(canonical).digest("hex"),
      ].join("\n");
      const response = await google(
        `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encode(options.signerEmail)}:signBlob`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            payload: Buffer.from(toSign).toString("base64"),
          }),
        }
      );
      if (!response.ok) {
        throw new Error(
          `Could not sign access to a demo object (${response.status}).`
        );
      }
      const { signedBlob } = (await response.json()) as { signedBlob: string };
      return `${storageOrigin}${path}?${query}&X-Goog-Signature=${Buffer.from(signedBlob, "base64").toString("hex")}`;
    },

    /** Requests one task in the selected Cloud Run job and returns its operation name. */
    async run(stage: CloudStage, env: Record<string, string>): Promise<string> {
      const job =
        stage === "capture" ? options.captureJob : options.generateJob;
      const response = await google(
        `https://run.googleapis.com/v2/${job}:run`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            overrides: {
              containerOverrides: [
                {
                  name: options.containerName,
                  env: Object.entries(env).map(
                    ([name, value]): { name: string; value: string } => ({
                      name,
                      value,
                    })
                  ),
                },
              ],
              taskCount: 1,
              timeout: stage === "capture" ? "480s" : "2100s",
            },
          }),
        }
      );
      if (!response.ok) {
        throw new Error(
          `Could not start the ${stage} job (${response.status}).`
        );
      }
      const { name } = (await response.json()) as { name: string };
      if (!operationNamePattern.test(name)) {
        throw new Error(
          `The ${stage} job did not return a valid operation name.`
        );
      }
      return name;
    },

    async operation(name: string): Promise<OperationStatus> {
      if (!operationNamePattern.test(name)) {
        throw new Error("The demo job has an invalid operation name.");
      }
      const response = await google(`https://run.googleapis.com/v2/${name}`);
      if (response.status === 404) {
        return "failed";
      }
      if (!response.ok) {
        throw new Error(
          `Could not check a demo operation (${response.status}).`
        );
      }
      const operation = (await response.json()) as {
        done?: boolean;
        error?: object;
      };
      return operation.done
        ? operation.error
          ? "failed"
          : "succeeded"
        : "running";
    },
  };
}
