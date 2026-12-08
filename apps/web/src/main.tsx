import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { isStatus, request, restore, switchAccount } from "./browser-session";
import { GoogleButton } from "./google-button";
import { CustomerForm, type CustomerAction } from "./customer-form";
import { RepresentativePortal } from "./representative";
import "./style.css";

type Locale = "en" | "hi";
const labels = {
  en: {
    customer: "Customer portal",
    loading: "Opening your link…",
    unavailable: "This link is unavailable.",
    failed: "We couldn't connect.",
    retry: "Try again",
    signIn: "Sign in to continue",
    signInFailed: "Google sign-in is unavailable. Try again.",
    mismatch:
      "This account can’t continue this request. Try a different Google account or contact the Business.",
    switch: "Use another account",
    switching: "Changing accounts…",
    ready: "You’re signed in.",
    empty: "There’s nothing you need to complete here right now.",
  },
  hi: {
    customer: "ग्राहक पोर्टल",
    loading: "आपका लिंक खुल रहा है…",
    unavailable: "यह लिंक उपलब्ध नहीं है।",
    failed: "कनेक्शन नहीं हो सका।",
    retry: "फिर कोशिश करें",
    signIn: "जारी रखने के लिए साइन इन करें",
    signInFailed: "Google साइन इन उपलब्ध नहीं है। फिर कोशिश करें।",
    mismatch:
      "यह खाता इस अनुरोध को जारी नहीं रख सकता। दूसरा Google खाता इस्तेमाल करें या बिज़नेस से संपर्क करें।",
    switch: "दूसरा खाता इस्तेमाल करें",
    switching: "खाता बदला जा रहा है…",
    ready: "आप साइन इन हैं।",
    empty: "अभी यहाँ कोई काम पूरा करना बाकी नहीं है।",
  },
} as const;

type Continuation =
  | {
      state: "ready";
      purpose: "unified" | "custom-form";
      label?: string;
      actions?: CustomerAction[];
    }
  | { state: "account-unavailable" };
type View =
  "loading" | "unavailable" | "failed" | "signin" | "mismatch" | "ready";

function CustomerPortal({ code }: { code?: string }) {
  const [locale, setLocale] = useState<Locale>(() =>
    navigator.language.startsWith("hi") ? "hi" : "en",
  );
  const t = labels[locale];
  const [view, setView] = useState<View>("loading");
  const [business, setBusiness] = useState("");
  const [purpose, setPurpose] = useState("");
  const [action, setAction] = useState<CustomerAction>();
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);
  const path = "/v1/customer/qr/" + code;
  const open = useCallback(
    async (afterLogin = false) => {
      const current = ++generation.current;
      setView("loading");
      setPurpose("");
      setAction(undefined);
      try {
        if (!code) {
          setView("unavailable");
          return;
        }
        const { businessName } = await request<{ businessName: string }>(path);
        if (current !== generation.current) return;
        setBusiness(businessName);
        const proceed = () => request<Continuation>(path + "/continue", {});
        const result = afterLogin ? await proceed() : await restore(proceed);
        if (current !== generation.current) return;
        if (result.state === "ready") {
          setPurpose(result.label ?? "");
          setAction(
            result.actions?.find(
              (item) => item.id === "customer.form.submit@1",
            ),
          );
        }
        setView(result.state === "ready" ? "ready" : "mismatch");
      } catch (error) {
        if (current !== generation.current) return;
        if (isStatus(error, 404)) setBusiness("");
        setView(
          isStatus(error, 404)
            ? "unavailable"
            : isStatus(error, 401)
              ? "signin"
              : "failed",
        );
      }
    },
    [code, path],
  );

  useEffect(() => {
    void open();
    const recheck = (event: PageTransitionEvent) => {
      if (event.persisted) void open();
    };
    window.addEventListener("pageshow", recheck);
    return () => {
      ++generation.current;
      window.removeEventListener("pageshow", recheck);
    };
  }, [open]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  async function changeAccount() {
    setBusy(true);
    try {
      await switchAccount();
      setPurpose("");
      setAction(undefined);
      setView("signin");
    } catch {
      setView("failed");
    } finally {
      setBusy(false);
    }
  }

  const login = useCallback(
    async (operation: Promise<void>) => {
      setView("loading");
      try {
        await operation;
        await open(true);
      } catch {
        setView("failed");
      }
    },
    [open],
  );

  return (
    <>
      <header>
        <span className="brand">DAILIO</span>
        <button
          className="quiet"
          onClick={() => setLocale(locale === "en" ? "hi" : "en")}
          lang={locale === "en" ? "hi" : "en"}
        >
          {locale === "en" ? "हिन्दी" : "English"}
        </button>
      </header>
      <main>
        <div className="panel">
          <p className="section">{t.customer}</p>
          <h1>{business || t.customer}</h1>
          {view === "loading" && <p role="status">{t.loading}</p>}
          {view === "unavailable" && <p role="status">{t.unavailable}</p>}
          {view === "failed" && (
            <>
              <p role="alert">{t.failed}</p>
              <button onClick={() => void open()}>{t.retry}</button>
            </>
          )}
          {view === "signin" && (
            <>
              <p>{t.signIn}</p>
              <GoogleButton onLogin={login} text={t} />
            </>
          )}
          {view === "mismatch" && <p role="status">{t.mismatch}</p>}
          {view === "ready" && (
            <>
              <p role="status">{t.ready}</p>
              {purpose && <h2>{purpose}</h2>}
              {action ? (
                <CustomerForm
                  key={action.configurationVersion}
                  action={action}
                  path={path}
                  locale={locale}
                  reload={() => void open()}
                />
              ) : (
                <p>{t.empty}</p>
              )}
            </>
          )}
          {(view === "ready" || view === "mismatch") && (
            <button
              className="quiet"
              disabled={busy}
              onClick={() => void changeAccount()}
            >
              {busy ? t.switching : t.switch}
            </button>
          )}
        </div>
      </main>
    </>
  );
}

const code = /^\/q\/([bmp]-[a-f0-9-]{36})\/?$/.exec(location.pathname)?.[1];
const businessId = /^\/configure\/((?:0|[1-9][0-9]*)[A-Z]+)\/?$/.exec(
  location.pathname,
)?.[1];
createRoot(document.getElementById("root")!).render(
  businessId ? (
    <RepresentativePortal businessId={businessId} />
  ) : (
    <CustomerPortal code={code} />
  ),
);
