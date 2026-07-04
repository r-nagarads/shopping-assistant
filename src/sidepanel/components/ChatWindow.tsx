import { useEffect, useRef } from "react";
import type { Message } from "../../lib/types";
import MessageBubble from "./MessageBubble";

export default function ChatWindow({ messages }: { messages: Message[] }) {
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
      {messages.length === 0 && (
        <p className="text-sm text-gray-500">
          Ask me to find a home appliance on Amazon.in — e.g. "front-load washing machine under
          ₹30,000, 4.5 stars, 7kg".
        </p>
      )}
      {messages.map((message) => (
        <MessageBubble key={message.id} message={message} />
      ))}
      <div ref={endRef} />
    </div>
  );
}
