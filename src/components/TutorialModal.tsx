import { useDesktopLayout } from '../hooks/useDesktopLayout';
import { supportsOpenWA } from '../utils/platformCapabilities';
import { mobileLiveTourSteps } from '../data/mobileTour';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, BookOpen, Compass, Keyboard, X } from 'lucide-react';
import ModalBackdrop from './ModalBackdrop';
import MobileGuide from './mobile/MobileGuide';
import ProgressBar from './ProgressBar';
import { desktopLiveTourSteps } from '../data/desktopTour';
import { appShortcuts } from '../data/shortcuts';
import { CURRENT_APP_VERSION } from '../services/appUpdateService';
import '../styles/tutorial-font.css';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onStartTour?: () => void;
}

function Guide({ onClose, onStartTour }: Omit<Props, 'isOpen'>) {
  const desktop = useDesktopLayout() && supportsOpenWA();
  const tourSteps = desktop ? desktopLiveTourSteps : mobileLiveTourSteps;
  const chapters = [...new Set(tourSteps.map(step => step.chapter).filter(Boolean))] as string[];
  const sections = desktop ? [...chapters, 'કીબોર્ડ શોર્ટકટ'] : chapters;
  const panel = useRef<HTMLDivElement>(null);
  const chaptersNav = useRef<HTMLElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [section, setSection] = useState(0);
  const reduced = useReducedMotion();
  const shortcuts = desktop && section === sections.length - 1;
  const steps = tourSteps.filter((step) => step.chapter === sections[section]);
  useEffect(() => {
    const nav = chaptersNav.current;
    const active = nav?.querySelector<HTMLElement>('[aria-current]');
    if (nav && active) {
      // Scroll only the chapter rail, never the dialog or its ancestors.
      const bounds = nav.getBoundingClientRect();
      const item = active.getBoundingClientRect();
      const left = item.left < bounds.left ? item.left - bounds.left : Math.max(0, item.right - bounds.right);
      const top = item.top < bounds.top ? item.top - bounds.top : Math.max(0, item.bottom - bounds.bottom);
      nav.scrollBy({ left, top, behavior: reduced ? 'auto' : 'smooth' });
    }
    content.current?.scrollTo({ top: 0, behavior: 'auto' });
  }, [section, reduced]);
  if (!desktop) return <MobileGuide onClose={onClose} onStartTour={onStartTour} />;
  return (
    <ModalBackdrop
      dialogRef={panel}
      className="guide-backdrop fixed inset-0 z-[160] flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="app-guide-title"
        className="guide-panel"
        lang="gu"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="guide-header">
          <BookOpen size={22} aria-hidden="true" />
          <div>
            <h2 id="app-guide-title">એપ માર્ગદર્શિકા</h2>
            <p>રોજિંદું કામ, એક પગલું આગળ · v{CURRENT_APP_VERSION}</p>
          </div>
          <button type="button" className="guide-close" onClick={onClose} aria-label="માર્ગદર્શિકા બંધ કરો">
            <X size={18} />
          </button>
        </header>
        <div className="guide-layout">
          <nav ref={chaptersNav} className="guide-chapters" aria-label="માર્ગદર્શિકાના વિભાગો">
            {sections.map((chapter, index) => (
              <button
                type="button"
                key={chapter}
                aria-current={section === index ? 'page' : undefined}
                onClick={() => setSection(index)}
              >
                <span>
                  {desktop && index === sections.length - 1 ? <Keyboard size={16} /> : String(index + 1).padStart(2, '0')}
                </span>
                {chapter}
              </button>
            ))}
          </nav>
          <div className="guide-content" ref={content}>
            <motion.section
              key={section}
              initial={{ opacity: reduced ? 1 : 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: reduced ? 0 : 0.2 }}
              aria-labelledby="guide-section-title"
            >
              <h3 id="guide-section-title">{sections[section]}</h3>
              {shortcuts ? (
                <>
                  <p className="guide-note">
                    Windows પર Ctrl કી સાથે શોર્ટકટ વાપરો. બ્રાઉઝર અમુક શોર્ટકટ પોતાના માટે રાખી શકે છે. ફોર્મ ખુલ્લું હોય
                    ત્યારે પાછળનું પેજ બદલાતું નથી.
                  </p>
                  <dl className="guide-shortcuts">
                    {appShortcuts.map((shortcut) => (
                      <div key={shortcut.keys}>
                        <dt>
                          <kbd lang="en">{shortcut.keys}</kbd>
                        </dt>
                        <dd>{shortcut.description}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              ) : (
                steps.map((step) => (
                  <article key={step.id}>
                    <h4>{step.title}</h4>
                    <p>{step.description}</p>
                  </article>
                ))
              )}
              {section === 0 && (
                <p className="guide-note">
                  {desktop
                    ? 'કમ્પ્યુટરમાં ઉપરનું મેનુ અને ડાબી સાઇડબાર વાપરો. ટ્રેકપેડ તથા માઉસ વ્હીલ બંને માટે સ્મૂથ સ્ક્રોલ, નાની સાઇડબારમાં હોવર નામ અને Esc થી પોપઅપ બંધ કરવાની સુવિધા છે.'
                    : 'નીચેના ટેબથી પેજ બદલો. કેટેગરી માટે ઉપરનો પટ્ટો વાપરો. પાછા જવા માટે ઉપરનું તીર અથવા તમારા ફોનનું બેક બટન વાપરો.'}
                </p>
              )}
              {sections[section] === 'સેટિંગ્સ' && (
                <p className="guide-note">
                  મદદ માટે: શ્રીનાથ ઑટો એડવાઇઝર · <a href="tel:9824566262">98245 66262</a>
                </p>
              )}
            </motion.section>
          </div>
        </div>
        <footer className="guide-footer">
          <ProgressBar label="માર્ગદર્શિકામાં સ્થાન" value={section + 1} max={sections.length} />
          <div className="guide-footer-actions">
            {onStartTour && (
              <button type="button" className="guide-button secondary" onClick={onStartTour}>
                <Compass size={16} /> લાઇવ ટૂર
              </button>
            )}
            <span className="guide-position">
              {section + 1} / {sections.length}
            </span>
            <button
              type="button"
              className="guide-button secondary"
              disabled={section === 0}
              onClick={() => setSection((value) => value - 1)}
              aria-label="પાછળ"
            >
              <ArrowLeft size={17} />
            </button>
            <button
              type="button"
              className="guide-button primary"
              onClick={() => (section === sections.length - 1 ? onClose() : setSection((value) => value + 1))}
            >
              {section === sections.length - 1 ? 'સમજાયું' : 'આગળ'}
              <ArrowRight size={16} />
            </button>
          </div>
        </footer>
      </div>
    </ModalBackdrop>
  );
}

export default function TutorialModal({ isOpen, onClose, onStartTour }: Props) {
  const launchTour = useRef(false);
  return createPortal(
    <AnimatePresence
      onExitComplete={() => {
        if (launchTour.current) {
          launchTour.current = false;
          onStartTour?.();
        }
      }}
    >
      {isOpen && (
        <Guide
          key="guide"
          onClose={onClose}
          onStartTour={
            onStartTour
              ? () => {
                  launchTour.current = true;
                  onClose();
                }
              : undefined
          }
        />
      )}
    </AnimatePresence>,
    document.body,
  );
}
