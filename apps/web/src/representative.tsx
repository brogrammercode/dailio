import { useCallback, useEffect, useState, type FormEvent } from "react";
import { isStatus, request, RequestError, restore } from "./browser-session";
import { GoogleButton } from "./google-button";

type Catalog = {
  businessName: string;
  scopes: string[];
  modules: { id: string; label: string }[];
};
type Field = {
  id: string;
  typeId: string;
  label: string;
  kind: string;
  required: boolean;
};
type Draft = {
  id: string;
  label: string;
  version: number;
  publishedVersion: number | null;
  scopes: string[];
  types: { id: string; label: string }[];
  fields: Field[];
  customerPurposes?: {
    id: string;
    label: string;
    path: string;
    released: boolean;
  }[];
};
type Command = { name: string; body: object; key: string };
type CommandResult = { id?: string; passed?: boolean };

const text = {
  en: {
    title: "Representative configuration",
    loading: "Opening configuration…",
    denied:
      "Configuration access is unavailable. Ask the Business owner to review your grant.",
    failed: "Could not load configuration.",
    retry: "Try again",
    signInFailed: "Google sign-in is unavailable.",
    signIn: "Sign in to check your configuration access.",
    modules: "Modules",
    empty: "No modules yet.",
    create: "Create module draft",
    module: "Module name",
    type: "Record type",
    field: "Field name",
    kind: "Field type",
    select: "Select a module to edit.",
    revision: "Revision",
    published: "Published",
    fields: "Fields",
    rename: "Save field name",
    preview: "Run synthetic preview",
    test: "Preview with synthetic data",
    publish: "Publish revision",
    confirm: "Publish this revision?",
    proceed: "Publish",
    cancel: "Cancel",
    saving: "Waiting for confirmation…",
    unknown: "Could not confirm the change. Retry the same request.",
    changed:
      "Configuration changed. Review the current revision and try again.",
    prerequisite:
      "This revision needs a successful preview for each record type before publishing.",
    blocked:
      "This revision cannot be published while affected work or dependencies block it.",
    previewPass: "Synthetic preview passed.",
    previewFail: "Synthetic preview found invalid inputs.",
    saved: "Change confirmed.",
    deniedEdit: "Your grant does not allow this action.",
    blank: "Leave blank",
    yes: "Yes",
    no: "No",
    invalid: "Check the inputs and try again.",
    release: "Release this form to customers",
    releaseFields: "Choose the fields customers may fill in.",
    fieldKind: {
      "short-text": "Short text",
      "long-text": "Long text",
      integer: "Integer",
      decimal: "Decimal",
      money: "Money in minor units",
      date: "Date",
      time: "Time",
      boolean: "Yes or no",
      url: "URL",
    },
  },
  hi: {
    title: "प्रतिनिधि कॉन्फ़िगरेशन",
    loading: "कॉन्फ़िगरेशन खुल रहा है…",
    denied:
      "कॉन्फ़िगरेशन एक्सेस उपलब्ध नहीं है। बिज़नेस के मालिक से अपनी अनुमति जाँचने को कहें।",
    failed: "कॉन्फ़िगरेशन लोड नहीं हुआ।",
    retry: "फिर कोशिश करें",
    signInFailed: "Google साइन इन उपलब्ध नहीं है।",
    signIn: "कॉन्फ़िगरेशन एक्सेस जाँचने के लिए साइन इन करें।",
    modules: "मॉड्यूल",
    empty: "अभी कोई मॉड्यूल नहीं है।",
    create: "मॉड्यूल ड्राफ़्ट बनाएँ",
    module: "मॉड्यूल का नाम",
    type: "रिकॉर्ड का प्रकार",
    field: "फ़ील्ड का नाम",
    kind: "फ़ील्ड का प्रकार",
    select: "संपादन के लिए मॉड्यूल चुनें।",
    revision: "संस्करण",
    published: "प्रकाशित",
    fields: "फ़ील्ड",
    rename: "फ़ील्ड का नाम सहेजें",
    preview: "परीक्षण पूर्वावलोकन चलाएँ",
    test: "परीक्षण डेटा से पूर्वावलोकन",
    publish: "संस्करण प्रकाशित करें",
    confirm: "यह संस्करण प्रकाशित करें?",
    proceed: "प्रकाशित करें",
    cancel: "रद्द करें",
    saving: "पुष्टि की प्रतीक्षा है…",
    unknown: "बदलाव की पुष्टि नहीं हुई। उसी अनुरोध को फिर भेजें।",
    changed: "कॉन्फ़िगरेशन बदल गया। वर्तमान संस्करण देखें और फिर कोशिश करें।",
    prerequisite: "प्रकाशन से पहले हर रिकॉर्ड प्रकार का सफल पूर्वावलोकन ज़रूरी है।",
    blocked: "संबंधित काम या निर्भरताओं के चलते यह संस्करण प्रकाशित नहीं हो सकता।",
    previewPass: "परीक्षण सफल रहा।",
    previewFail: "परीक्षण में अमान्य इनपुट मिले।",
    saved: "बदलाव की पुष्टि हुई।",
    deniedEdit: "आपकी अनुमति से यह कार्रवाई उपलब्ध नहीं है।",
    blank: "खाली छोड़ें",
    yes: "हाँ",
    no: "नहीं",
    invalid: "इनपुट जाँचें और फिर कोशिश करें।",
    release: "ग्राहकों के लिए यह फ़ॉर्म जारी करें",
    releaseFields: "वे फ़ील्ड चुनें जिन्हें ग्राहक भर सकते हैं।",
    fieldKind: {
      "short-text": "छोटा टेक्स्ट",
      "long-text": "लंबा टेक्स्ट",
      integer: "पूर्णांक",
      decimal: "दशमलव",
      money: "पैसे में राशि",
      date: "तारीख",
      time: "समय",
      boolean: "हाँ या नहीं",
      url: "URL",
    },
  },
} as const;
type Locale = keyof typeof text;
type Notice = Exclude<keyof (typeof text)["en"], "fieldKind">;

export function RepresentativePortal({ businessId }: { businessId: string }) {
  const [locale, setLocale] = useState<Locale>(() =>
    navigator.language.startsWith("hi") ? "hi" : "en",
  );
  const t = text[locale];
  const [catalog, setCatalog] = useState<Catalog>();
  const [draft, setDraft] = useState<Draft>();
  const [screen, setScreen] = useState<
    "loading" | "ready" | "signin" | "denied" | "failed"
  >("loading");
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Command>();
  const [confirm, setConfirm] = useState(false);
  const [typeId, setTypeId] = useState("");
  const path = "/v1/representative/businesses/" + businessId + "/configuration";

  const load = useCallback(async () => {
    setScreen("loading");
    setDraft(undefined);
    try {
      setCatalog(await restore(() => request<Catalog>(path)));
      setScreen("ready");
    } catch (error) {
      setCatalog(undefined);
      setScreen(
        isStatus(error, 401)
          ? "signin"
          : isStatus(error, 403)
            ? "denied"
            : "failed",
      );
    }
  }, [path]);
  useEffect(() => {
    void load();
    const reopen = (event: PageTransitionEvent) => {
      if (event.persisted) void load();
    };
    window.addEventListener("pageshow", reopen);
    return () => window.removeEventListener("pageshow", reopen);
  }, [load]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const signIn = useCallback(
    async (operation: Promise<void>) => {
      setScreen("loading");
      try {
        await operation;
        await load();
      } catch {
        setScreen("failed");
      }
    },
    [load],
  );

  async function select(id: string) {
    setBusy(true);
    setDraft(undefined);
    setConfirm(false);
    try {
      const result = await restore(() =>
        request<Draft>(path + "/modules/" + id),
      );
      setDraft(result);
      setTypeId(result.types[0]?.id ?? "");
    } catch (error) {
      if (isStatus(error, 403) || isStatus(error, 401)) await load();
      else setNotice("failed");
    } finally {
      setBusy(false);
    }
  }

  async function submit(command: Command) {
    if (busy) return;
    setBusy(true);
    setPending(command);
    setNotice(undefined);
    try {
      const result = await restore(() =>
        request<CommandResult>(
          path + "/commands/" + command.name,
          command.body,
          command.key,
        ),
      );
      setPending(undefined);
      if (command.name === "configuration.module.create@1" && result.id) {
        await load();
        await select(result.id);
      } else if (draft) await select(draft.id);
      setNotice(
        result.passed === undefined
          ? "saved"
          : result.passed
            ? "previewPass"
            : "previewFail",
      );
    } catch (error) {
      if (
        !(error instanceof RequestError) ||
        error.status >= 500 ||
        error.status === 429
      ) {
        setNotice("unknown");
      } else {
        setPending(undefined);
        if (error.status === 403 || error.status === 401) {
          await load();
          setNotice("deniedEdit");
        } else if (error.code === "PREVIEW_REQUIRED") setNotice("prerequisite");
        else if (
          error.code === "PUBLICATION_BLOCKED" ||
          error.code === "CONFIGURATION_DEPENDENCY_CONFLICT"
        )
          setNotice("blocked");
        else if (error.status === 412 || error.status === 409) {
          if (draft) await select(draft.id);
          setNotice("changed");
        } else setNotice("invalid");
      }
    } finally {
      setBusy(false);
    }
  }

  function command(name: string, input: object, target?: Draft) {
    if (pending) return;
    void submit({
      name,
      key: crypto.randomUUID(),
      body: {
        input,
        ...(target
          ? { resourceId: target.id, expectedVersion: target.version }
          : {}),
      },
    });
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    command("configuration.module.create@1", {
      label: form.get("label"),
      recordTypeLabel: form.get("type"),
      fields: [{ label: form.get("field"), kind: form.get("kind") }],
    });
  }

  function preview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(
      draft.fields
        .filter((field) => field.typeId === typeId)
        .flatMap((field) => {
          const value = form.get(field.id);
          if (typeof value !== "string" || !value) return [];
          return [
            [
              field.id,
              field.kind === "boolean"
                ? value === "true"
                : field.kind === "money"
                  ? { currency: "INR", minorUnits: value }
                  : value,
            ],
          ];
        }),
    );
    command(
      "configuration.preview.run@1",
      {
        synthetic: true,
        label: "Representative preview",
        recordTypeId: typeId,
        values,
        persona: "editor",
        expected: "accepted",
        simulatedAt: new Date().toISOString().split(".")[0] + "Z",
      },
      draft,
    );
  }

  const locked = busy || pending !== undefined;
  const mayEdit = catalog?.scopes.includes("configuration.edit-draft");
  return (
    <>
      <header>
        <span className="brand">DAILIO</span>
        <button
          className="quiet"
          onClick={() => setLocale(locale === "en" ? "hi" : "en")}
        >
          {locale === "en" ? "हिन्दी" : "English"}
        </button>
      </header>
      <main className="config">
        <h1>{catalog?.businessName ?? t.title}</h1>
        {screen === "loading" && <p role="status">{t.loading}</p>}
        {screen === "denied" && <p role="status">{t.denied}</p>}
        {screen === "failed" && (
          <>
            <p role="alert">{t.failed}</p>
            <button onClick={() => void load()}>{t.retry}</button>
          </>
        )}
        {screen === "signin" && (
          <>
            <p>{t.signIn}</p>
            <GoogleButton text={t} onLogin={signIn} />
          </>
        )}
        {screen === "ready" && catalog && (
          <>
            {notice && <p role="status">{t[notice]}</p>}
            {busy && <p role="status">{t.saving}</p>}
            {pending && !busy && (
              <button onClick={() => void submit(pending)}>{t.retry}</button>
            )}
            <div className="configuration-layout">
              <section className="config-panel">
                <h2>{t.modules}</h2>
                {catalog.modules.length === 0 && <p>{t.empty}</p>}
                <ul className="module-list">
                  {catalog.modules.map((module) => (
                    <li key={module.id}>
                      <button
                        className="quiet"
                        aria-pressed={draft?.id === module.id}
                        disabled={locked}
                        onClick={() => {
                          setNotice(undefined);
                          void select(module.id);
                        }}
                      >
                        {module.label}
                      </button>
                    </li>
                  ))}
                </ul>
                {mayEdit && (
                  <form onSubmit={create} className="config-form">
                    <h2>{t.create}</h2>
                    <label>
                      {t.module}
                      <input name="label" required maxLength={120} />
                    </label>
                    <label>
                      {t.type}
                      <input name="type" required maxLength={120} />
                    </label>
                    <label>
                      {t.field}
                      <input name="field" required maxLength={120} />
                    </label>
                    <label>
                      {t.kind}
                      <select name="kind">
                        {Object.entries(t.fieldKind).map(([key, label]) => (
                          <option key={key} value={key}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button disabled={locked}>{t.create}</button>
                  </form>
                )}
              </section>
              <section className="config-panel" aria-label={t.fields}>
                {!draft ? (
                  <p>{t.select}</p>
                ) : (
                  <>
                    <h2>{draft.label}</h2>
                    <p>
                      {t.revision} {draft.version}
                      {draft.publishedVersion !== null && (
                        <>
                          {" "}
                          · {t.published} {draft.publishedVersion}
                        </>
                      )}
                    </p>
                    <h3>{t.fields}</h3>
                    {draft.fields.map((field) =>
                      mayEdit ? (
                        <form
                          key={field.id + "." + draft.version}
                          className="inline-form"
                          onSubmit={(event) => {
                            event.preventDefault();
                            command(
                              "configuration.field.rename@1",
                              {
                                fieldId: field.id,
                                label: new FormData(event.currentTarget).get(
                                  "label",
                                ),
                              },
                              draft,
                            );
                          }}
                        >
                          <label>
                            {t.field}
                            <input
                              name="label"
                              defaultValue={field.label}
                              required
                              maxLength={120}
                            />
                          </label>
                          <button className="quiet" disabled={locked}>
                            {t.rename}
                          </button>
                        </form>
                      ) : (
                        <p key={field.id}>{field.label}</p>
                      ),
                    )}
                    {draft.scopes.includes("configuration.preview") &&
                      draft.types.length > 0 && (
                        <form
                          className="config-form"
                          key={draft.id + "." + draft.version}
                          onSubmit={preview}
                        >
                          <h3>{t.test}</h3>
                          <label>
                            {t.type}
                            <select
                              value={typeId}
                              onChange={(event) =>
                                setTypeId(event.target.value)
                              }
                            >
                              {draft.types.map((type) => (
                                <option key={type.id} value={type.id}>
                                  {type.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          {draft.fields
                            .filter(
                              (field) =>
                                field.typeId === typeId &&
                                Object.hasOwn(t.fieldKind, field.kind),
                            )
                            .map((field) => (
                              <label key={field.id}>
                                {field.label}
                                {field.kind === "boolean" ? (
                                  <select
                                    name={field.id}
                                    required={field.required}
                                  >
                                    <option value="">{t.blank}</option>
                                    <option value="true">{t.yes}</option>
                                    <option value="false">{t.no}</option>
                                  </select>
                                ) : (
                                  <input
                                    name={field.id}
                                    required={field.required}
                                    type={
                                      ["date", "time", "url"].includes(
                                        field.kind,
                                      )
                                        ? field.kind
                                        : "text"
                                    }
                                  />
                                )}
                              </label>
                            ))}
                          <button className="quiet" disabled={locked}>
                            {t.preview}
                          </button>
                        </form>
                      )}
                    {draft.scopes.includes("configuration.publish") &&
                      draft.publishedVersion !== draft.version &&
                      (confirm ? (
                        <div className="confirm">
                          <p>{t.confirm}</p>
                          <button
                            disabled={locked}
                            onClick={() => {
                              setConfirm(false);
                              command(
                                "configuration.module.publish@1",
                                {},
                                draft,
                              );
                            }}
                          >
                            {t.proceed}
                          </button>
                          <button
                            className="quiet"
                            onClick={() => setConfirm(false)}
                          >
                            {t.cancel}
                          </button>
                        </div>
                      ) : (
                        <button
                          disabled={locked}
                          onClick={() => setConfirm(true)}
                        >
                          {t.publish}
                        </button>
                      ))}
                    {draft.customerPurposes?.map((purpose) => (
                      <section className="config-form" key={purpose.id}>
                        <h3>
                          <a href={purpose.path} rel="noreferrer">
                            {purpose.label}
                          </a>
                        </h3>
                        {!purpose.released &&
                          draft.publishedVersion === draft.version &&
                          draft.scopes.includes("configuration.publish") &&
                          typeId && (
                            <form
                              className="config-form"
                              onSubmit={(event) => {
                                event.preventDefault();
                                command(
                                  "configuration.customer-form.release@1",
                                  {
                                    purposeId: purpose.id,
                                    typeId,
                                    fieldIds: new FormData(
                                      event.currentTarget,
                                    ).getAll("field"),
                                  },
                                  draft,
                                );
                              }}
                            >
                              <p>{t.releaseFields}</p>
                              <label>
                                {t.type}
                                <select
                                  value={typeId}
                                  onChange={(event) =>
                                    setTypeId(event.target.value)
                                  }
                                >
                                  {draft.types.map((type) => (
                                    <option key={type.id} value={type.id}>
                                      {type.label}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              {draft.fields
                                .filter(
                                  (field) =>
                                    field.typeId === typeId &&
                                    Object.hasOwn(t.fieldKind, field.kind),
                                )
                                .map((field) => (
                                  <label className="check-row" key={field.id}>
                                    <input
                                      name="field"
                                      type="checkbox"
                                      value={field.id}
                                    />
                                    {field.label}
                                  </label>
                                ))}
                              <button disabled={locked}>{t.release}</button>
                            </form>
                          )}
                      </section>
                    ))}
                  </>
                )}
              </section>
            </div>
          </>
        )}
      </main>
    </>
  );
}
