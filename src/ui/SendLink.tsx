import { useState } from "react";
import { roomUrl } from "./nav.ts";

// The phone's own share sheet, or the clipboard where there isn't one.
export function SendLink({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const shares = "share" in navigator;
  // Browsers only offer either one on a secure address.
  if (!shares && !("clipboard" in navigator)) return null;
  const send = async () => {
    const url = roomUrl(code);
    try {
      if (shares) return await navigator.share({ title: "Highball", url });
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      // The share sheet was closed without sending.
    }
  };
  return (
    <button type="button" className="btn small" onClick={() => void send()}>
      {shares ? "Send link" : copied ? "Link copied" : "Copy link"}
    </button>
  );
}
