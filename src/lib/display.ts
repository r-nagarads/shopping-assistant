import type { Product, SearchSession } from "./types";

export const MAX_DISPLAYED_PRODUCTS = 6;

// skip-verdict products are hidden by default — a wall of "don't buy this"
// cards isn't a good first impression. They're only surfaced on a session
// explicitly built to reveal them (SearchSession.showSkipped), triggered when
// the user asks to see what was left out.
export function getDisplayProducts(session: Pick<SearchSession, "products" | "showSkipped">): Product[] {
  const pool = session.showSkipped
    ? session.products.filter((p) => p.analysis?.verdict === "skip")
    : session.products.filter((p) => p.analysis?.verdict !== "skip");
  return pool.slice(0, MAX_DISPLAYED_PRODUCTS);
}
