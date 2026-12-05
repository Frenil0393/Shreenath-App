import { AnimatePresence, motion } from "motion/react";
import IosSpinner from "../icons/IosSpinner";
import ProgressBar from "../ProgressBar";
import AppLogo from "../../../icon-mobile.png";

export default function MobileLoader({
  visible,
  message = "Loading",
}: {
  visible: boolean;
  message?: string;
}) {
  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          className="m-loader"
          role="status"
          aria-live="polite"
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
        >
          <div className="m-loader-card">
            <img src={AppLogo} alt="" />
            <strong>Shreenath Auto</strong>
            <IosSpinner size={24} />
            <span>{message}</span>
            <ProgressBar label={message} />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
