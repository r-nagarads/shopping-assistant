import { useEffect, useState } from "react";
import type { ProgressBroadcast, UserMessageRequest, UserMessageResponse } from "../lib/messages";
import { clearConversation, getApiKey, getConversation } from "../lib/storage";
import type { Message } from "../lib/types";
import ChatInput from "./components/ChatInput";
import ChatWindow from "./components/ChatWindow";
import LoadingIndicator from "./components/LoadingIndicator";

export default function App() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState<boolean | null>(null);

  useEffect(() => {
    getConversation().then((conversation) => setMessages(conversation?.messages ?? []));
    getApiKey().then((key) => setHasApiKey(Boolean(key)));

    // Keep the service worker (and its offscreen document) alive while the
    // panel is open. Without this, Chrome puts the SW to sleep after ~30s idle,
    // destroying the offscreen document. The next query then races against
    // offscreen script load and silently returns zero results.
    // Auto-reconnects if Chrome does kill the SW between queries.
    let keepAlivePort: chrome.runtime.Port | null = null;
    function connectKeepalive() {
      keepAlivePort = chrome.runtime.connect({ name: "keepalive" });
      keepAlivePort.onDisconnect.addListener(() => {
        if (chrome.runtime.lastError) return; // panel is closing — stop reconnecting
        setTimeout(connectKeepalive, 100);
      });
    }
    connectKeepalive();

    const onMessage = (message: ProgressBroadcast) => {
      if (message.type === "progress") setProgress(message.text);
    };
    chrome.runtime.onMessage.addListener(onMessage);

    const onStorageChange = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string,
    ) => {
      if (areaName === "local" && "anthropicApiKey" in changes) {
        setHasApiKey(Boolean(changes.anthropicApiKey.newValue));
      }
    };
    chrome.storage.onChanged.addListener(onStorageChange);

    return () => {
      keepAlivePort?.disconnect();
      chrome.runtime.onMessage.removeListener(onMessage);
      chrome.storage.onChanged.removeListener(onStorageChange);
    };
  }, []);

  function handleNewSearch() {
    clearConversation();
    setMessages([]);
    setProgress(null);
    setError(null);
  }

  function handleSend(text: string) {
    if (!text.trim()) return;
    setMessages((prev) => [
      ...prev,
      { id: crypto.randomUUID(), role: "user", content: text, timestamp: new Date().toISOString() },
    ]);
    setError(null);
    setProgress("Thinking...");

    chrome.runtime.sendMessage(
      { type: "user_message", text } satisfies UserMessageRequest,
      (response: UserMessageResponse | undefined) => {
        setProgress(null);
        if (chrome.runtime.lastError) {
          setError(chrome.runtime.lastError.message ?? "Something went wrong.");
          return;
        }
        if (response?.type === "assistant_message") {
          setMessages((prev) => [...prev, response.message]);
        } else if (response?.type === "error") {
          setError(response.text);
        }
      },
    );
  }

  return (
    <div className="flex h-screen flex-col bg-gray-50">
      <header className="flex items-center justify-between border-b border-gray-200 bg-white px-4 py-3">
        <h1 className="text-sm font-semibold text-gray-900">Shopping Assistant — Amazon.in</h1>
        {messages.length > 0 && (
          <button
            onClick={handleNewSearch}
            disabled={!!progress}
            className="text-xs text-indigo-600 hover:text-indigo-800 disabled:opacity-40"
          >
            New Search
          </button>
        )}
      </header>

      {hasApiKey === false && (
        <div className="bg-amber-50 px-4 py-2 text-sm text-amber-800">
          Set your Anthropic API key in{" "}
          <button className="underline" onClick={() => chrome.runtime.openOptionsPage()}>
            extension options
          </button>{" "}
          to get started.
        </div>
      )}

      <ChatWindow messages={messages} />

      {progress && <LoadingIndicator text={progress} />}
      {error && <div className="px-4 py-2 text-sm text-red-600">{error}</div>}

      <ChatInput onSend={handleSend} disabled={hasApiKey === false} />
    </div>
  );
}
