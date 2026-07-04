export default function LoadingIndicator({ text }: { text: string }) {
  return (
    <div className="flex items-center gap-2 px-4 py-2 text-sm text-gray-500">
      <span className="h-2 w-2 animate-pulse rounded-full bg-indigo-500" />
      {text}
    </div>
  );
}
