import { getDisplayProducts } from "../../lib/display";
import type { Message } from "../../lib/types";
import ProductCard from "./ProductCard";

export default function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === "user";
  const displayProducts = message.searchSession ? getDisplayProducts(message.searchSession) : [];

  return (
    <div className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}>
      <div
        className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${
          isUser ? "bg-indigo-600 text-white" : "border border-gray-200 bg-white text-gray-900"
        }`}
      >
        {message.content}
      </div>
      {displayProducts.length > 0 && (
        <div className="mt-2 w-full space-y-2">
          {displayProducts.map((product) => (
            <ProductCard
              key={product.asin}
              product={product}
              isBestBuy={product.asin === message.searchSession?.result?.bestBuyAsin}
            />
          ))}
        </div>
      )}
    </div>
  );
}
