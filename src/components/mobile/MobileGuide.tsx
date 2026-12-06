import { useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Compass, X } from 'lucide-react';
import { mobileLiveTourSteps } from '../../data/mobileTour';
import { CURRENT_APP_VERSION } from '../../services/appUpdateService';
import ProgressBar from '../ProgressBar';
import MobileDialog from './MobileDialog';

export default function MobileGuide({ onClose, onStartTour }: { onClose: () => void; onStartTour?: () => void }) {
  const [index, setIndex] = useState(0);
  const reduced = useReducedMotion();
  const step = mobileLiveTourSteps[index];
  return <MobileDialog label="App guide" onClose={onClose} className="m-guide">
    <header className="m-dialog-heading"><div><small>શ્રીનાથ ઓટો · v{CURRENT_APP_VERSION}</small><h2>એપ માર્ગદર્શિકા</h2></div><button aria-label="Close guide" onClick={onClose}><X size={20} /></button></header>
    <div className="m-guide-progress"><ProgressBar value={index + 1} max={mobileLiveTourSteps.length} label="Guide progress" /></div>
    <div className="m-guide-stage" lang="gu"><AnimatePresence initial={false}><motion.article key={index} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduced ? .08 : .16 }}><span>{step.chapter}</span><h3>{step.title}</h3><p>{step.description}</p></motion.article></AnimatePresence></div>
    <div className="m-guide-paging"><button disabled={index === 0} onClick={() => setIndex(value => value - 1)} aria-label="Previous topic"><ArrowLeft size={19} /></button><span>{index + 1} / {mobileLiveTourSteps.length}</span><button disabled={index === mobileLiveTourSteps.length - 1} onClick={() => setIndex(value => value + 1)} aria-label="Next topic"><ArrowRight size={19} /></button></div>
    {onStartTour && (
      <footer className="m-dialog-footer m-guide-footer">
        <button
          type="button"
          className="m-form-save-btn m-guide-tour-btn"
          onClick={onStartTour}
        >
          <Compass size={18} />
          <span>એપમાં જોઈને શીખો</span>
        </button>
      </footer>
    )}
  </MobileDialog>;
}
