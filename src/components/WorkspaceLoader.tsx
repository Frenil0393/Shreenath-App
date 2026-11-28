import IosSpinner from './icons/IosSpinner';

export default function WorkspaceLoader() {
  return (
    <div className="workspace-loader" role="status" aria-live="polite">
      <IosSpinner size={24} className="text-[#007aff]" />
      <span>Opening workspace…</span>
    </div>
  );
}
