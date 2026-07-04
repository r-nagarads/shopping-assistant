import type { Product, Verdict } from "../../lib/types";

// User-facing labels — softer than the raw verdict values, since "skip" and
// "wait" read as judgmental rather than helpful in a consumer-facing card.
const VERDICT_LABELS: Record<Verdict, string> = {
  best_buy: "Best Buy",
  good: "Good Option",
  skip: "Not Recommended",
  wait: "Limited Data",
};

const VERDICT_STYLES: Record<Verdict, string> = {
  best_buy: "bg-green-100 text-green-800",
  good: "bg-blue-100 text-blue-800",
  skip: "bg-amber-100 text-amber-800",
  wait: "bg-gray-100 text-gray-800",
};

export default function ProductCard({ product, isBestBuy }: { product: Product; isBestBuy: boolean }) {
  const analysis = product.analysis;

  return (
    <a
      href={product.productUrl}
      target="_blank"
      rel="noreferrer"
      className={`block rounded-lg border bg-white p-3 hover:border-indigo-300 ${
        isBestBuy ? "border-green-400 ring-1 ring-green-200" : "border-gray-200"
      }`}
    >
      <div className="flex gap-3">
        {product.imageUrl && (
          <img
            src={product.imageUrl}
            alt={product.title}
            className="h-16 w-16 flex-shrink-0 rounded object-contain"
          />
        )}
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-medium text-gray-900">{product.title}</p>
          <p className="mt-1 text-sm font-semibold text-gray-900">
            ₹{product.price.toLocaleString("en-IN")}
          </p>
          <p className="text-xs text-gray-500">
            {product.rating}★ ({product.reviewCount.toLocaleString("en-IN")} reviews)
          </p>
        </div>
        {analysis && (
          <span
            className={`h-fit rounded px-2 py-0.5 text-xs font-medium ${VERDICT_STYLES[analysis.verdict]}`}
          >
            {VERDICT_LABELS[analysis.verdict]}
          </span>
        )}
      </div>
      {analysis && (
        <div className="mt-2 text-xs text-gray-700">
          <p>{analysis.summary}</p>
          {analysis.pros.length > 0 && <p className="mt-1 text-green-700">+ {analysis.pros.join(" · ")}</p>}
          {analysis.cons.length > 0 && <p className="text-red-700">- {analysis.cons.join(" · ")}</p>}
        </div>
      )}
    </a>
  );
}
