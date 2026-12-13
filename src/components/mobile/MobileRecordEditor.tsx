import { IndianRupee, RotateCcw, X } from "lucide-react";
import type { ComponentProps } from "react";
import type RecordEditor from "../desktop/RecordEditor";
import DatePicker from "../DatePicker";
import IosSelect from "../IosSelect";
import type { RecordFormData } from "../RecordFormModal";
import { formatRupeeDisplay, getPendingPaymentSummary, parsePendingAmount } from "../../utils/pendingPayments";

type Props = ComponentProps<typeof RecordEditor>;

export default function MobileRecordEditor(p: Props) {
  const field = (
    key: keyof RecordFormData,
    label: string,
    placeholder: string,
    kind = "text",
    required = false
  ) => {
    const hasError = Boolean(p.errors[key]);
    return (
      <div className={`m-form-row ${hasError ? "m-row-error" : ""}`} key={key}>
        <label
          htmlFor={p.titleId + "-" + key}
          className={hasError ? "m-label-error" : ""}
        >
          {label}
          {required && <span className="sr-only"> (required)</span>}
        </label>
        <div className="m-field-control">
          <input
            id={p.titleId + "-" + key}
            type={kind}
            className="m-field-input"
            inputMode={
              kind === "tel" ? "numeric" : kind === "number" ? "decimal" : "text"
            }
            enterKeyHint="next"
            autoComplete="off"
            maxLength={kind === "tel" ? 10 : undefined}
            value={p.value[key]}
            placeholder={placeholder}
            aria-required={required}
            aria-invalid={hasError}
            aria-describedby={
              hasError ? p.titleId + "-" + key + "-error" : undefined
            }
            onChange={(event) =>
              p.onField(
                key,
                key === "phoneNumber"
                  ? event.target.value.replace(/\D/g, "").slice(0, 10)
                  : key === "vehicleNumber"
                  ? event.target.value.toUpperCase()
                  : event.target.value
              )
            }
          />
          <button
            type="button"
            aria-label={"Clear " + label.toLowerCase()}
            className="m-field-clear-btn"
            tabIndex={p.value[key] ? 0 : -1}
            style={{ opacity: p.value[key] ? 0.8 : 0.35 }}
            onClick={() => {
              p.onField(key, "");
              document.getElementById(p.titleId + "-" + key)?.focus();
            }}
          >
            <X size={15} />
          </button>
        </div>
        {hasError && (
          <p
            className="sr-only"
            id={p.titleId + "-" + key + "-error"}
            role="status"
          >
            {p.errors[key]}
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      className="m-editor"
      onKeyDown={(event) => {
        if (
          event.key !== "Enter" ||
          !(event.target instanceof HTMLInputElement)
        )
          return;
        event.preventDefault();
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            "input,textarea,button[aria-haspopup]"
          )
        );
        const index = controls.indexOf(event.target);
        const next = controls[index + 1];
        if (next) next.focus();
        else event.target.blur();
      }}
    >
      {/* Screen-reader accessible title (hidden visually to match design mock) */}
      <header className="sr-only">
        <h2 id={p.titleId}>{p.title}</h2>
      </header>

      {/* Quick action buttons for edit mode (fixed at top of modal) */}
      {p.editing && (
        <div className="m-quick-actions">
          <button
            type="button"
            className="m-quick-pill m-quick-whatsapp"
            onClick={p.onWhatsApp}
            disabled={!p.onWhatsApp}
          >
            Whatsapp
          </button>
          <button
            type="button"
            className="m-quick-pill m-quick-sms"
            onClick={p.onSms}
            disabled={!p.onSms}
          >
            SMS
          </button>
          <button
            type="button"
            className="m-quick-pill m-quick-delete"
            onClick={p.onDelete}
            disabled={!p.onDelete}
          >
            Delete
          </button>
        </div>
      )}

      {/* Middle scrollable body for all form fields */}
      <div className="m-editor-scroll">
        <div className="m-form-group">
          {field("vehicleNumber", "Vehicle Number", "GJ01AB1234", "text", true)}
          {field("clientName", "Client Name", "Enter name", "text", true)}
          {field("phoneNumber", "Phone Number", "1234567890", "tel", true)}
          {field("vehicleDetails", "Vehicle Detail", "e.g., Honda Activa 5G")}
          {p.type === "pending" &&
            field("amount", "Amount", "5000", "number", true)}
          {p.type === "pending" && p.editing && (p.onReceivePayment || p.pendingSection?.payments?.length) && (() => {
            const summary = getPendingPaymentSummary(p.pendingSection);
            return (
              <>
                <div className="m-form-row">
                  <div className="min-w-0 flex-1 py-2">
                    <div className="text-[14px] font-medium" style={{ color: "var(--apple-ink)" }}>
                      {summary.hasPartialHistory
                        ? `Paid ₹${formatRupeeDisplay(summary.paidTotal)} / ₹${formatRupeeDisplay(summary.originalTotal)}`
                        : "Partial payment"}
                    </div>
                    <div className="text-[11.5px]" style={{ color: "var(--apple-muted)" }}>
                      {summary.hasPartialHistory
                        ? `Remaining ₹${formatRupeeDisplay(summary.remaining)}`
                        : "Record cash, UPI or bank payment"}
                    </div>
                  </div>
                  {p.onReceivePayment && (
                    <button
                      type="button"
                      onClick={p.onReceivePayment}
                      className="m-payment-chip is-green shrink-0"
                    >
                      <IndianRupee size={12} className="mr-1" />
                      Receive
                    </button>
                  )}
                </div>
                {summary.payments.length > 0 && (
                  <div className="m-payment-history-inline">
                    {summary.payments.map((entry) => (
                      <div key={entry.id} className="m-payment-history-line">
                        <span className="truncate">
                          {entry.date.split("-").reverse().join("/")} · +₹{formatRupeeDisplay(parsePendingAmount(entry.amount))}
                          {entry.note ? ` (${entry.note})` : ""}
                        </span>
                        {p.onUndoPendingPayment && (
                          <button
                            type="button"
                            onClick={() => p.onUndoPendingPayment?.(entry.id)}
                            className="m-trash-restore-btn !h-6 !px-2.5 !text-[11px]"
                            style={{ background: "var(--delete-soft)", color: "var(--apple-error)" }}
                          >
                            <RotateCcw size={10} />
                            Undo
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            );
          })()}
          <div className={`m-form-row ${Boolean(p.errors.expiryDate) ? "m-row-error" : ""}`}>
            <label
              htmlFor={p.titleId + "-date"}
              className={Boolean(p.errors.expiryDate) ? "m-label-error" : ""}
            >
              {p.type === "pending" ? "Due Date" : "Expiry Date"}
            </label>
            <div className="m-date-box-wrap">
              <DatePicker
                id={p.titleId + "-date"}
                value={p.value.expiryDate}
                max={p.type === "pending" ? p.today : undefined}
                onChange={(value) => p.onField("expiryDate", value)}
                aria-invalid={Boolean(p.errors.expiryDate)}
                aria-describedby={
                  p.errors.expiryDate ? p.titleId + "-date-error" : undefined
                }
                className="m-date-control"
              />
            </div>
            {p.errors.expiryDate && (
              <p
                className="sr-only"
                id={p.titleId + "-date-error"}
                role="status"
              >
                {p.errors.expiryDate}
              </p>
            )}
          </div>
          {p.type === "insurance" && (
            <div className="m-form-row">
              <label htmlFor={p.titleId + "-company"}>Insurance Company</label>
              {p.companyMode === "list" && p.companies.length ? (
                <IosSelect
                  id={p.titleId + "-company"}
                  value={p.value.insuranceCompany}
                  options={p.companies}
                  title="Insurance Company"
                  placeholder="Pop-up"
                  className="m-insurance-select"
                  onChange={(value) => {
                    if (value === "__custom") {
                      p.onCompanyMode("custom");
                      p.onField("insuranceCompany", "");
                    } else p.onField("insuranceCompany", value);
                  }}
                />
              ) : (
                <div className="m-field-control">
                  <input
                    id={p.titleId + "-company"}
                    className="m-field-input"
                    value={p.value.insuranceCompany}
                    placeholder="Pop-up"
                    onChange={(event) =>
                      p.onField("insuranceCompany", event.target.value)
                    }
                  />
                  <button
                    type="button"
                    aria-label="Clear insurance company"
                    className="m-field-clear-btn"
                    tabIndex={p.value.insuranceCompany ? 0 : -1}
                    style={{ opacity: p.value.insuranceCompany ? 0.8 : 0.35 }}
                    onClick={() => {
                      p.onField("insuranceCompany", "");
                      if (p.companies.length > 0) p.onCompanyMode("list");
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              )}
            </div>
          )}
          <div className="m-form-row">
            <label htmlFor={p.titleId + "-notes"}>Notes</label>
            <div className="m-field-control">
              <input
                id={p.titleId + "-notes"}
                type="text"
                className="m-field-input"
                value={p.value.notes}
                onChange={(event) => p.onField("notes", event.target.value)}
                placeholder="Extra information…"
              />
              <button
                type="button"
                aria-label="Clear notes"
                className="m-field-clear-btn"
                tabIndex={p.value.notes ? 0 : -1}
                style={{ opacity: p.value.notes ? 0.8 : 0.35 }}
                onClick={() => {
                  p.onField("notes", "");
                  document.getElementById(p.titleId + "-notes")?.focus();
                }}
              >
                <X size={15} />
              </button>
            </div>
          </div>
        </div>
      </div>
      <footer className="m-dialog-footer">
        <button
          type="button"
          className="m-form-cancel-btn"
          onClick={p.onClose}
        >
          Cancel
        </button>
        <button
          type="button"
          className="m-form-save-btn"
          onClick={p.onSave}
        >
          {p.editing ? "Update" : "Save"}
        </button>
      </footer>
    </div>
  );
}
