import { motion } from "motion/react";
import { WhatsAppIcon, SmsIcon } from "../icons/MessagingIcons";

interface Props {
  onWhatsApp?: () => void;
  onSms?: () => void;
  onDelete?: () => void;
  compact?: boolean;
  clientName?: string;
}

/** Identical geometry for both channels; only their colour and icon differ. */
export default function MobileChannelActions({
  onWhatsApp,
  onSms,
  onDelete,
  compact = false,
  clientName,
}: Props) {
  const channels = {
    whatsapp: { label: "Whatsapp", Icon: WhatsAppIcon, action: onWhatsApp },
    sms: { label: "Message", Icon: SmsIcon, action: onSms },
  };
  const order = compact
    ? (["sms", "whatsapp"] as const)
    : (["whatsapp", "sms"] as const);
  return (
    <div
      className={compact ? "m-channel-actions is-compact" : "m-channel-actions"}
      data-count={onDelete ? 3 : 2}
    >
      {order.map((channel) => {
        const { label, Icon, action } = channels[channel];
        return (
          <motion.button
            key={channel}
            type="button"
            className="m-channel-button"
            data-channel={channel}
            disabled={!action}
            onClick={action}
            aria-label={clientName ? `${label} ${clientName}` : label}
            whileTap={{ scale: 0.96 }}
            transition={{ type: "spring", stiffness: 500, damping: 28 }}
          >
            <span className="m-channel-symbol">
              <Icon />
            </span>
            {!compact && <span>{label}</span>}
          </motion.button>
        );
      })}
      {onDelete && (
        <motion.button
          type="button"
          className="m-channel-button"
          data-channel="delete"
          onClick={onDelete}
          whileTap={{ scale: 0.94 }}
          transition={{ type: "spring", stiffness: 500, damping: 28 }}
        >
          Delete
        </motion.button>
      )}
    </div>
  );
}
