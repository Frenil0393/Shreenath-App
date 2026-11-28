import { AnimatePresence, motion } from "motion/react";
import IosSpinner from "../icons/IosSpinner";
import ProgressBar from "../ProgressBar";
import AppLogo from "../../../icon-mobile.png";

export default function MobileLoader({ visible }: { visible: boolean }) {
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
            <IosSpinner size={22} className="text-[#007aff]" />
            <span>Loading</span>
            <ProgressBar label="Loading workspace" />
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
