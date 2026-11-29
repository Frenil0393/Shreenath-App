import IosSpinner from './icons/IosSpinner';

export default function WorkspaceLoader() {
  return (
    <div className="workspace-loader" role="status" aria-live="polite">
      <IosSpinner size={26} />
      <span>Opening workspace…</span>
    </div>
  );
}
