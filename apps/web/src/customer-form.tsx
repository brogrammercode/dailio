import { useState, type FormEvent } from "react";
import { request, RequestError, restore } from "./browser-session";

export type CustomerAction = {
  id: "customer.form.submit@1";
  expectedVersion: number;
  configurationVersion: number;
  fields: { id: string; kind: string; label: string; required: boolean }[];
  blockedReason?: "FORM_UNAVAILABLE";
};

const labels = {
  en: {
    submit: "Send request",
    sending: "Sending request…",
    confirmed: "Request confirmed.",
    unknown: "Could not confirm the request.",
    retry: "Retry the same request",
    changed: "The form changed. Load the current form.",
    denied: "This request is unavailable for your account.",
    blocked: "This form is temporarily unavailable.",
    invalid: "Check your entries and try again.",
    no: "No",
    yes: "Yes",
    blank: "Choose an answer",
  },
  hi: {
    submit: "अनुरोध भेजें",
    sending: "अनुरोध भेजा जा रहा है…",
    confirmed: "अनुरोध की पुष्टि हुई।",
    unknown: "अनुरोध की पुष्टि नहीं हुई।",
    retry: "वही अनुरोध फिर भेजें",
    changed: "फ़ॉर्म बदल गया। वर्तमान फ़ॉर्म खोलें।",
    denied: "यह अनुरोध आपके खाते के लिए उपलब्ध नहीं है।",
    blocked: "यह फ़ॉर्म अभी उपलब्ध नहीं है।",
    invalid: "अपनी प्रविष्टियाँ जाँचें और फिर कोशिश करें।",
    no: "नहीं",
    yes: "हाँ",
    blank: "उत्तर चुनें",
  },
} as const;

export function CustomerForm({
  action,
  path,
  locale,
  reload,
}: {
  action: CustomerAction;
  path: string;
  locale: keyof typeof labels;
  reload: () => void;
}) {
  const t = labels[locale];
  const [pending, setPending] = useState<{ key: string; body: object }>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<keyof typeof t>();
  const [refresh, setRefresh] = useState(false);

  async function send(next: { key: string; body: object }) {
    setBusy(true);
    setNotice(undefined);
    setPending(next);
    try {
      const receipt = await restore(() =>
        request<{ id: string; status: string }>(
          path + "/actions",
          next.body,
          next.key,
        ),
      );
      if (
        receipt?.status !== "confirmed" ||
        !/^(0|[1-9][0-9]*)[A-Z]+$/.test(receipt.id)
      ) {
        setNotice("unknown");
        return;
      }
      setNotice("confirmed");
      setPending(undefined);
    } catch (error) {
      if (
        !(error instanceof RequestError) ||
        error.status >= 500 ||
        error.status === 429
      )
        setNotice("unknown");
      else {
        setPending(undefined);
        if (error.status === 412) {
          setNotice("changed");
          setRefresh(true);
        } else if (error.status === 401 || error.status === 403) {
          setNotice("denied");
          setRefresh(true);
        } else
          setNotice(error.code === "FORM_UNAVAILABLE" ? "blocked" : "invalid");
      }
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || pending || refresh || notice === "confirmed") return;
    const form = new FormData(event.currentTarget);
    const values = Object.fromEntries(
      action.fields.flatMap((field) => {
        const raw = form.get(field.id);
        if (typeof raw !== "string" || !raw) return [];
        return [
          [
            field.id,
            field.kind === "boolean"
              ? raw === "true"
              : field.kind === "money"
                ? { currency: "INR", minorUnits: raw }
                : raw,
          ],
        ];
      }),
    );
    void send({
      key: crypto.randomUUID(),
      body: {
        actionId: action.id,
        expectedVersion: action.expectedVersion,
        configurationVersion: action.configurationVersion,
        values,
      },
    });
  }

  if (action.blockedReason) return <p role="status">{t.blocked}</p>;
  if (notice === "confirmed") return <p role="status">{t.confirmed}</p>;
  if (refresh)
    return (
      <p role="status">
        <button className="quiet" onClick={reload}>
          {t[notice ?? "changed"]}
        </button>
      </p>
    );
  return (
    <form className="config-form" onSubmit={submit}>
      {busy && <p role="status">{t.sending}</p>}
      {notice && <p role="status">{t[notice]}</p>}
      {action.fields.map((field) => (
        <label key={field.id}>
          {field.label}
          {field.kind === "boolean" ? (
            <select
              name={field.id}
              required={field.required}
              disabled={!!pending}
            >
              <option value="">{t.blank}</option>
              <option value="true">{t.yes}</option>
              <option value="false">{t.no}</option>
            </select>
          ) : (
            <input
              name={field.id}
              required={field.required}
              disabled={!!pending}
              type={
                ["date", "time", "url"].includes(field.kind)
                  ? field.kind
                  : "text"
              }
            />
          )}
        </label>
      ))}
      {pending ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void send(pending)}
        >
          {t.retry}
        </button>
      ) : (
        <button>{t.submit}</button>
      )}
    </form>
  );
}
