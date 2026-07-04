import { useEffect, useState } from "react";
import type { AssociateTags } from "../lib/storage";
import { DEFAULT_ASSOCIATE_TAGS, getApiKey, getAssociateTags, setApiKey, setAssociateTags } from "../lib/storage";
import type { Verdict } from "../lib/types";

const VERDICT_LABELS: Record<Verdict, string> = {
  best_buy: "Best buy",
  good: "Good",
  skip: "Skip",
  wait: "Wait",
};

export default function OptionsApp() {
  const [apiKey, setApiKeyInput] = useState("");
  const [tags, setTagsInput] = useState<AssociateTags>(DEFAULT_ASSOCIATE_TAGS);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    getApiKey().then((key) => {
      if (key) setApiKeyInput(key);
    });
    getAssociateTags().then(setTagsInput);
  }, []);

  async function handleSave() {
    await Promise.all([setApiKey(apiKey.trim()), setAssociateTags(tags)]);
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="mx-auto max-w-md p-8">
      <h1 className="text-lg font-semibold text-gray-900">Shopping Assistant — Options</h1>
      <p className="mt-1 text-sm text-gray-600">
        Enter your Anthropic API key. It's stored locally in your browser and never leaves this
        device — there's no backend.
      </p>

      <label className="mt-6 block text-sm font-medium text-gray-700" htmlFor="apiKey">
        Anthropic API key
      </label>
      <input
        id="apiKey"
        type="password"
        className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-400"
        placeholder="sk-ant-..."
        value={apiKey}
        onChange={(e) => setApiKeyInput(e.target.value)}
      />

      <h2 className="mt-8 text-sm font-semibold text-gray-900">Amazon Associates tracking IDs</h2>
      <p className="mt-1 text-sm text-gray-600">
        One tracking ID per recommendation verdict, appended to product links as{" "}
        <code className="text-xs">?tag=...</code> so Associates Central reports conversions
        per-verdict. These are placeholders until you enroll in the amazon.in Associates program —
        product links work fine either way, they just won't attribute purchases until replaced
        with real tracking IDs.
      </p>
      {Object.entries(VERDICT_LABELS).map(([verdict, label]) => (
        <div key={verdict} className="mt-3">
          <label className="block text-sm font-medium text-gray-700" htmlFor={`tag-${verdict}`}>
            {label}
          </label>
          <input
            id={`tag-${verdict}`}
            type="text"
            className="mt-1 w-full rounded border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-indigo-400"
            value={tags[verdict as Verdict]}
            onChange={(e) => setTagsInput((prev) => ({ ...prev, [verdict]: e.target.value }))}
          />
        </div>
      ))}

      <button
        className="mt-6 rounded bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        onClick={handleSave}
        disabled={!apiKey.trim()}
      >
        Save
      </button>

      {saved && <p className="mt-2 text-sm text-green-700">Saved.</p>}
    </div>
  );
}
