export class RequestError extends Error {
  constructor(
    readonly status: number,
    readonly code?: string,
  ) {
    super("Request failed");
  }
}
export async function request<T>(
  path: string,
  input?: object,
  key?: string,
): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    redirect: "error",
    ...(input
      ? {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(key ? { "Idempotency-Key": key } : {}),
          },
          body: JSON.stringify(input),
        }
      : {}),
  });
  if (!response.ok) {
    const body: { code?: unknown } | null = await response
      .json()
      .catch(() => null);
    throw new RequestError(
      response.status,
      typeof body?.code === "string" ? body.code : undefined,
    );
  }
  return response.status === 204
    ? (undefined as T)
    : ((await response.json()) as T);
}

export function isStatus(error: unknown, status: number) {
  return error instanceof RequestError && error.status === status;
}

const identity = "/v1/identity/browser/";
let refreshOperation: Promise<void> | undefined;

function refresh() {
  if (!refreshOperation) {
    refreshOperation = request<void>(identity + "refresh", {}).finally(() => {
      refreshOperation = undefined;
    });
  }
  return refreshOperation;
}

export async function restore<T>(opened: () => Promise<T>): Promise<T> {
  try {
    return await opened();
  } catch (error) {
    if (!isStatus(error, 401)) throw error;
  }
  const recover = async () => {
    // Another tab may have refreshed the shared cookie before this lock.
    try {
      return await opened();
    } catch (error) {
      if (!isStatus(error, 401)) throw error;
    }
    await refresh();
    return opened();
  };
  return navigator.locks
    ? navigator.locks.request("dailio-browser-session", recover)
    : recover();
}

export async function switchAccount() {
  const signOut = async () => {
    await request<void>(identity + "logout", {});
    window.google?.accounts.id.disableAutoSelect();
  };
  await (navigator.locks
    ? navigator.locks.request("dailio-browser-session", signOut)
    : signOut());
}

interface GoogleWidget {
  initialize(options: {
    client_id: string;
    nonce: string;
    auto_select: boolean;
    ux_mode: "popup";
    callback(response: { credential: string }): void;
  }): void;
  renderButton(
    host: HTMLElement,
    options: { theme: "outline"; size: "large" },
  ): void;
  disableAutoSelect(): void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleWidget } };
  }
}

let googleLoad: Promise<void> | undefined;
function loadGoogle() {
  if (window.google) return Promise.resolve();
  if (!googleLoad) {
    googleLoad = new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      script.onload = () => resolve();
      script.onerror = () => {
        googleLoad = undefined;
        script.remove();
        reject(new Error("Google sign-in unavailable"));
      };
      document.head.append(script);
    });
  }
  return googleLoad;
}

export async function mountGoogleButton(
  host: HTMLElement,
  login: (promise: Promise<void>) => void,
  active: () => boolean,
) {
  const clientId = import.meta.env.VITE_OP_GOOGLE_CLIENT_ID;
  if (!clientId) throw new Error("Google sign-in configuration is required");
  const [intent] = await Promise.all([
    request<{ state: string; nonce: string }>(identity + "intents", {}),
    loadGoogle(),
  ]);
  const google = window.google?.accounts.id;
  if (!google) throw new Error("Google sign-in unavailable");
  if (!active()) return;
  let used = false;
  google.initialize({
    client_id: clientId,
    nonce: intent.nonce,
    auto_select: false,
    ux_mode: "popup",
    callback(response) {
      if (!active() || used) return;
      used = true;
      login(
        request<void>(identity + "finish", {
          state: intent.state,
          idToken: response.credential,
        }),
      );
    },
  });
  google.renderButton(host, { theme: "outline", size: "large" });
}
