export default function FieldFeedback({ id, message }: { id?: string; message?: string }) {
  return (
    <p id={id} className="glass-field-error" data-visible={Boolean(message)} aria-live="polite" aria-atomic="true">
      {message || '\u00a0'}
    </p>
  );
}
