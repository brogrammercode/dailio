import { useEffect, useRef, useState } from "react";
import { mountGoogleButton } from "./browser-session";

export function GoogleButton({
  onLogin,
  text,
}: {
  onLogin: (operation: Promise<void>) => void;
  text: { signInFailed: string; retry: string };
}) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    const target = host.current!;
    target.replaceChildren();
    void mountGoogleButton(target, onLogin, () => active).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      target.replaceChildren();
    };
  }, [attempt, onLogin]);
  return (
    <>
      <div ref={host} />
      {failed && (
        <>
          <p role="status">{text.signInFailed}</p>
          <button
            onClick={() => {
              setFailed(false);
              setAttempt(attempt + 1);
            }}
          >
            {text.retry}
          </button>
        </>
      )}
    </>
  );
}
