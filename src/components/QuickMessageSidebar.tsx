"use client";

import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
  FormEvent,
} from "react";
import { MessageSquare, Send, X, AlertCircle } from "lucide-react";

type Message = {
  id: string;
  content: string;
  sender: "patient" | "dentist";
  createdAt: string;
  _state?: "pending" | "failed";
};

type Props = {
  scanId: string;
  sender?: "patient" | "dentist";
  suggested?: string;
};

const FALLBACK_POLL_MS = 15000;

export default function QuickMessageSidebar({
  scanId,
  sender = "patient",
  suggested = "",
}: Props) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [draft, setDraft] = useState(suggested);
  const [sending, setSending] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const eventSourceRef = useRef<EventSource | null>(null);

  const mergeMessages = useCallback((serverMessages: Message[]) => {
    setMessages((prev) => {
      const pending = prev.filter(
        (m) => m._state === "pending" || m._state === "failed",
      );
      const existingIds = new Set(serverMessages.map((m) => m.id));
      const stillPending = pending.filter((m) => !existingIds.has(m.id));
      return [...serverMessages, ...stillPending];
    });
  }, []);

  const loadThread = useCallback(async () => {
    const res = await fetch(
      `/api/messaging?scanId=${encodeURIComponent(scanId)}`,
      {
        cache: "no-store",
      },
    );

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = (await res.json()) as {
      threadId: string;
      messages: Message[];
    };

    setThreadId(data.threadId);
    mergeMessages(data.messages);
    setLoadError(null);

    return data.threadId;
  }, [scanId, mergeMessages]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    let pollTimer: number | null = null;

    async function setup() {
      try {
        const resolvedThreadId = await loadThread();
        if (cancelled) return;

        const es = new EventSource(
          `/api/messaging?threadId=${encodeURIComponent(resolvedThreadId)}&stream=true`,
        );
        eventSourceRef.current = es;

        es.addEventListener("ready", () => {
          setLoadError(null);
        });

        es.addEventListener("message", (event) => {
          const incoming = JSON.parse((event as MessageEvent).data) as Message;

          setMessages((prev) => {
            // remove optimistic message that matches this real one
            const filtered = prev.filter((m) => {
              if (m._state !== "pending") return true;

              return !(
                m.content === incoming.content && m.sender === incoming.sender
              );
            });

            // avoid duplicate real messages
            const exists = filtered.some((m) => m.id === incoming.id);
            if (exists) return filtered;

            return [...filtered, incoming];
          });

          setLoadError(null);
        });

        es.onerror = () => {
          setLoadError("Live updates disconnected. Retrying with polling.");

          es.close();
          eventSourceRef.current = null;

          pollTimer = window.setInterval(async () => {
            try {
              await loadThread();
            } catch (err) {
              setLoadError((err as Error).message);
            }
          }, FALLBACK_POLL_MS);
        };
      } catch (err) {
        if (!cancelled) {
          setLoadError((err as Error).message);

          pollTimer = window.setInterval(async () => {
            try {
              await loadThread();
            } catch (e) {
              setLoadError((e as Error).message);
            }
          }, FALLBACK_POLL_MS);
        }
      }
    }

    void setup();

    return () => {
      cancelled = true;
      eventSourceRef.current?.close();
      eventSourceRef.current = null;
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [open, loadThread]);

  useEffect(() => {
    if (!listRef.current) return;
    listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, open]);

  const sendMessage = useCallback(
    async (content: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;

      const tempId = `tmp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const optimistic: Message = {
        id: tempId,
        content: trimmed,
        sender,
        createdAt: new Date().toISOString(),
        _state: "pending",
      };

      setMessages((prev) => [...prev, optimistic]);
      setDraft("");
      setSending(true);

      try {
        const res = await fetch("/api/messaging", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            scanId,
            threadId,
            content: trimmed,
            sender,
          }),
        });

        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const data = (await res.json()) as {
          threadId: string;
          message: Message;
        };

        setMessages((prev) => {
          const withoutTemp = prev.filter((m) => m.id !== tempId);

          // prevent duplicate if SSE already added it
          const exists = withoutTemp.some((m) => m.id === data.message.id);
          if (exists) return withoutTemp;

          return [...withoutTemp, data.message];
        });

        setThreadId(data.threadId);
      } catch (err) {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempId ? { ...m, _state: "failed" as const } : m,
          ),
        );
        setDraft(trimmed);
      } finally {
        setSending(false);
      }
    },
    [scanId, threadId, sender],
  );

  const retryFailed = useCallback(
    (msg: Message) => {
      setMessages((prev) => prev.filter((m) => m.id !== msg.id));
      sendMessage(msg.content);
    },
    [sendMessage],
  );

  const onSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      sendMessage(draft);
    },
    [draft, sendMessage],
  );

  return (
    <>
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-40 flex items-center gap-2 rounded-full bg-blue-500 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-blue-900/40 transition hover:bg-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-300"
          aria-label="Message your clinic"
        >
          <MessageSquare size={16} />
          Message your clinic
        </button>
      )}

      <aside
        role="dialog"
        aria-label="Quick message to your clinic"
        aria-hidden={!open}
        className={`fixed right-0 top-0 z-50 flex h-full w-full flex-col border-l border-zinc-800 bg-zinc-950 text-white shadow-2xl transition-transform duration-300 sm:w-96
          ${open ? "translate-x-0" : "translate-x-full"}`}
      >
        <header className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <p className="text-[11px] uppercase tracking-widest text-blue-300">
              Your Clinic
            </p>
            <h2 className="text-sm font-semibold">Quick message</h2>
          </div>
          <button
            onClick={() => setOpen(false)}
            className="rounded-full p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            aria-label="Close message panel"
          >
            <X size={16} />
          </button>
        </header>

        <div ref={listRef} className="flex-1 space-y-3 overflow-y-auto p-4">
          {loadError && (
            <div className="flex items-start gap-2 rounded border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-300">
              <AlertCircle size={14} className="mt-0.5 shrink-0" />
              <p>{loadError}</p>
            </div>
          )}

          {messages.length === 0 && !loadError && (
            <div className="mt-8 text-center text-sm text-zinc-500">
              No messages yet. Send a question about your scan and your clinic
              will respond shortly.
            </div>
          )}

          {messages.map((m) => {
            const mine = m.sender === sender;
            return (
              <div
                key={m.id}
                className={`flex ${mine ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm leading-relaxed
                    ${mine ? "bg-blue-500/90 text-white" : "bg-zinc-800 text-zinc-100"}
                    ${m._state === "pending" ? "opacity-60" : ""}
                    ${m._state === "failed" ? "ring-1 ring-red-400/60" : ""}`}
                >
                  <p className="whitespace-pre-wrap">{m.content}</p>
                  <div className="mt-1 flex items-center justify-end gap-2 text-[10px] text-white/70">
                    {m._state === "pending" && <span>Sending…</span>}
                    {m._state === "failed" && (
                      <button
                        onClick={() => retryFailed(m)}
                        className="underline"
                      >
                        Failed · retry
                      </button>
                    )}
                    {!m._state && (
                      <time dateTime={m.createdAt}>
                        {new Date(m.createdAt).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <form onSubmit={onSubmit} className="border-t border-zinc-800 p-3">
          <div className="flex items-end gap-2">
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              rows={2}
              placeholder="Ask your clinic a question about your scan…"
              className="flex-1 resize-none rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-white placeholder-zinc-500 focus:border-blue-500 focus:outline-none"
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage(draft);
                }
              }}
            />
            <button
              type="submit"
              disabled={!draft.trim() || sending}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-500 text-white transition hover:bg-blue-400 disabled:opacity-40"
              aria-label="Send message"
            >
              <Send size={16} />
            </button>
          </div>
          <p className="mt-2 text-[10px] text-zinc-500">
            Enter to send · Shift+Enter for a new line
          </p>
        </form>
      </aside>
    </>
  );
}
