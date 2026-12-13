import { motion } from "motion/react";
import { IndianRupee } from "lucide-react";
import { WhatsAppIcon, SmsIcon } from "../icons/MessagingIcons";

const RupeeIcon = () => <IndianRupee strokeWidth={2.2} />;

interface Props {
  onPayment?: () => void;
  onWhatsApp?: () => void;
  onSms?: () => void;
  onDelete?: () => void;
  compact?: boolean;
  clientName?: string;
  vehicleNumber?: string;
}

/** Identical geometry for compact/full actions; only colour and icon differ per channel. */
export default function MobileChannelActions({
  onPayment,
  onWhatsApp,
  onSms,
  onDelete,
  compact = false,
  clientName,
  vehicleNumber,
}: Props) {
  const channels = {
    payment: {
      label: "Receive payment",
      title: "Receive payment (જમા)",
      Icon: RupeeIcon,
      action: onPayment,
    },
    whatsapp: {
      label: "Whatsapp",
      title: undefined,
      Icon: WhatsAppIcon,
      action: onWhatsApp,
    },
    sms: {
      label: "Message",
      title: undefined,
      Icon: SmsIcon,
      action: onSms,
    },
  };
  const order = compact
    ? onPayment
      ? (["payment", "sms", "whatsapp"] as const)
      : (["sms", "whatsapp"] as const)
    : (["whatsapp", "sms"] as const);
  const actionCount = order.length + (onDelete ? 1 : 0);
  return (
    <div
      className={compact ? "m-channel-actions is-compact" : "m-channel-actions"}
      data-count={actionCount}
    >
      {order.map((channel) => {
        const { label, title, Icon, action } = channels[channel];
        const ariaTarget =
          channel === "payment" ? vehicleNumber || clientName : clientName;
        return (
          <motion.button
            key={channel}
            type="button"
            className="m-channel-button"
            data-channel={channel}
            disabled={!action}
            onClick={action}
            title={title}
            aria-label={ariaTarget ? `${label} ${ariaTarget}` : label}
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
