"use client";

import { useParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

type Message = { id: string; direction: string; body: string; createdAt: string };

export function ChatClient() {
  const params = useParams<{ slug: string }>();
  const slug = params.slug;
  const visitorId = useMemo(() => {
    if (typeof window === "undefined") return "";
    const key = `oc-chat-${slug}`;
    const existing = window.localStorage.getItem(key);
    if (existing) return existing;
    const next = crypto.randomUUID();
    window.localStorage.setItem(key, next);
    return next;
  }, [slug]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [body, setBody] = useState("");
  const [greeting, setGreeting] = useState("Hi, how can we help?");
  const [workspaceName, setWorkspaceName] = useState("Chat");
  const [color, setColor] = useState("#e11d2e");
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!visitorId) return;
    let active = true;
    function pull() {
      fetch(`/api/public/chat/${slug}?visitorId=${encodeURIComponent(visitorId)}`)
        .then(async (response) => {
          const data = (await response.json()) as { error?: string; greeting?: string; workspaceName?: string; color?: string; messages?: Message[] };
          if (!active) return;
          if (!response.ok) {
            setError(data.error || "Chat is unavailable");
            return;
          }
          setGreeting(data.greeting || "Hi, how can we help?");
          setWorkspaceName(data.workspaceName || "Chat");
          setColor(data.color || "#e11d2e");
          setMessages(data.messages || []);
        })
        .catch(() => {
          if (active) setError("Chat is unavailable");
        });
    }
    pull();
    const timer = window.setInterval(pull, 4000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [slug, visitorId]);

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!body.trim()) return;
    setPending(true);
    setError("");
    try {
      const response = await fetch(`/api/public/chat/${slug}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ visitorId, name, email, body }),
      });
      const data = (await response.json()) as { error?: string; messages?: Message[] };
      if (!response.ok) throw new Error(data.error || "Could not send");
      setMessages(data.messages || []);
      setBody("");
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-[var(--paper)] text-[var(--ink)]">
      <header className="px-4 py-3 text-white" style={{ background: color }}>
        <p className="text-sm font-semibold">{workspaceName}</p>
        <p className="text-xs text-white/80">{greeting}</p>
      </header>
      <div className="flex-1 space-y-2 overflow-auto px-4 py-4">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
              message.direction === "inbound" ? "ml-auto bg-[#e11d2e] text-white" : "bg-[var(--raised)]"
            }`}
          >
            {message.body}
          </div>
        ))}
      </div>
      <form className="space-y-2 border-t border-[var(--line)] p-3" onSubmit={(event) => void send(event)}>
        {error ? <p className="text-sm text-[#9f1239]">{error}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <input className="rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-sm" placeholder="Your name" value={name} onChange={(event) => setName(event.target.value)} />
          <input className="rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-sm" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </div>
        <div className="flex gap-2">
          <input className="flex-1 rounded-xl border border-[var(--line-strong)] bg-[var(--card)] px-3 py-2 text-sm" placeholder="Write a message" value={body} onChange={(event) => setBody(event.target.value)} />
          <button className="rounded-xl px-3 py-2 text-sm font-semibold text-white" style={{ background: color }} disabled={pending}>
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
