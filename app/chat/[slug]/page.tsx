import { Suspense } from "react";
import { ChatClient } from "./chat-client";

export default function PublicChatPage() {
  return (
    <Suspense fallback={<p className="p-6 text-sm text-[var(--muted)]">Loading chat…</p>}>
      <ChatClient />
    </Suspense>
  );
}
