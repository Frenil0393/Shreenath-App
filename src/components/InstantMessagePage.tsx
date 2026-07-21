import { forwardRef, useImperativeHandle, useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, PanInfo } from 'framer-motion';
import { RecordType, MessageTemplate } from '../types';
import FormPage from './FormPage';

export interface InstantMessagePageHandle {
  handleBackPress: () => boolean;
}

interface InstantMessagePageProps {
  initialTab: RecordType;
  templates: MessageTemplate;
  signature: string;
  isBottomNavHidden?: boolean;
  keyboardHeight?: number;
  onTextInputFocusChange?: (isFocused: boolean) => void;
  onActiveTabChange?: (tab: RecordType) => void;
}

// iOS-style swipe animation variants
const pageVariants = {
  enter: (direction: number) => ({
    x: direction > 0 ? '100%' : '-100%',
    opacity: 0,
  }),
  center: {
    x: 0,
    opacity: 1,
  },
  exit: (direction: number) => ({
    x: direction < 0 ? '100%' : '-100%',
    opacity: 0,
  }),
};

const pageTransition = {
  type: 'spring' as const,
  stiffness: 300,
  damping: 30,
  mass: 0.8,
};

const TAB_ORDER: RecordType[] = ['insurance', 'puc', 'fitness', 'registration', 'pending'];

const InstantMessagePage = forwardRef<InstantMessagePageHandle, InstantMessagePageProps>(
  (
    {
      initialTab,
      templates,
      signature,
      isBottomNavHidden = false,
      keyboardHeight = 0,
      onTextInputFocusChange,
      onActiveTabChange,
    },
    ref
  ) => {
    const [activeTab, setActiveTab] = useState<RecordType>(initialTab);
    const [direction, setDirection] = useState(0);
    const [dragOffset, setDragOffset] = useState(0);
    const isDragging = useRef(false);
    const prevInitialTabRef = useRef<RecordType>(initialTab);

    useImperativeHandle(ref, () => ({
      handleBackPress: () => {
        return false;
      },
    }));

    useEffect(() => {
      if (prevInitialTabRef.current === initialTab) {
        return;
      }
      const previousIndex = TAB_ORDER.indexOf(prevInitialTabRef.current);
      const nextIndex = TAB_ORDER.indexOf(initialTab);
      setDirection(nextIndex > previousIndex ? 1 : -1);
      setActiveTab(initialTab);
      setDragOffset(0);
      isDragging.current = false;
      prevInitialTabRef.current = initialTab;
    }, [initialTab]);

    const handleTabChange = (newTab: RecordType) => {
      const currentIndex = TAB_ORDER.indexOf(activeTab);
      const newIndex = TAB_ORDER.indexOf(newTab);
      setDirection(newIndex > currentIndex ? 1 : -1);
      setActiveTab(newTab);
      onActiveTabChange?.(newTab);
    };

    // Handle swipe gestures
    const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
      isDragging.current = false;

      const threshold = 100;
      const velocity = info.velocity.x;

      if (Math.abs(info.offset.x) > threshold || Math.abs(velocity) > 500) {
        const currentIndex = TAB_ORDER.indexOf(activeTab);

        if (info.offset.x > 0 && currentIndex > 0) {
          handleTabChange(TAB_ORDER[currentIndex - 1]);
        } else if (info.offset.x < 0 && currentIndex < TAB_ORDER.length - 1) {
          handleTabChange(TAB_ORDER[currentIndex + 1]);
        }
      }

      setDragOffset(0);
    };

    return (
      <div className="flex h-full w-full flex-col overflow-hidden" data-ignore-top-swipe="true">
        {/* Content with Swipe Animation */}
        <div className="relative flex-1 overflow-hidden">
          <AnimatePresence initial={false} custom={direction} mode="popLayout">
            <motion.div
              key={activeTab}
              custom={direction}
              variants={pageVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={pageTransition}
              drag="x"
              dragConstraints={{ left: 0, right: 0 }}
              dragElastic={0.2}
              onDrag={(_event, info) => {
              isDragging.current = true;
              setDragOffset(info.offset.x);
              }}
              onDragEnd={handleDragEnd}
              className="absolute inset-0 m-0 p-0" // Ensure no margin or padding
              style={{
              cursor: isDragging.current ? 'grabbing' : 'grab',
              transform: `translateX(${dragOffset}px)`,
              transition: isDragging.current
                ? 'none'
                : 'transform 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
              margin: 0, // Remove any inline margin
              padding: 0, // Remove any inline padding
              }}
            >
              <FormPage
                  type={activeTab}
                  templates={templates}
                  signature={signature}
                  isBottomNavHidden={isBottomNavHidden}
                  keyboardHeight={keyboardHeight}
                  onTextInputFocusChange={onTextInputFocusChange}
                />
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    );
  }
);

InstantMessagePage.displayName = 'InstantMessagePage';

export default InstantMessagePage;
