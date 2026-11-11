/** Quiet placeholder while a Workspace screen's snapshot loads. */
export default function WorkspaceLoading() {
  return (
    <div className="op-page" aria-busy="true" aria-live="polite">
      <div className="ca-well h-7 w-56" />
      <div className="mt-5 flex gap-6">
        {Array.from({ length: 5 }, (_, i) => <div key={i} className="ca-well h-10 w-28" />)}
      </div>
      <div className="ca-well mt-8 h-64 w-full" />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
