import CategoryTransition from './desktop/CategoryTransition';
import { forwardRef, useImperativeHandle } from 'react';
import { RecordType, MessageTemplate, SentReminderEntry } from '../types';
import FormPage from './FormPage';

export interface InstantMessagePageHandle {
  handleBackPress: () => boolean;
}

interface InstantMessagePageProps {
  initialTab: RecordType;
  onSetSentReminders?: (value: SentReminderEntry[] | ((previous: SentReminderEntry[]) => SentReminderEntry[])) => void;
  templates: MessageTemplate;
  signature: string;
  isBottomNavHidden?: boolean;
  keyboardHeight?: number;
  onTextInputFocusChange?: (isFocused: boolean) => void;
  onActiveTabChange?: (tab: RecordType) => void;
}



const InstantMessagePage = forwardRef<InstantMessagePageHandle, InstantMessagePageProps>(
  (
    {
      initialTab,
      onSetSentReminders,
      templates,
      signature,
      isBottomNavHidden = false,
      keyboardHeight = 0,
      onTextInputFocusChange,
    },
    ref,
  ) => {
    const activeTab = initialTab;
    useImperativeHandle(ref, () => ({ handleBackPress: () => false }));
      return (
        <div className="desktop-instant relative flex h-full w-full flex-col overflow-hidden">
          <CategoryTransition value={activeTab}>
            <FormPage
              type={activeTab}
              onSetSentReminders={onSetSentReminders}
              templates={templates}
              signature={signature}
              isBottomNavHidden={isBottomNavHidden}
              keyboardHeight={keyboardHeight}
              onTextInputFocusChange={onTextInputFocusChange}
            />
          </CategoryTransition>
        </div>
      );

  },
);
InstantMessagePage.displayName = "InstantMessagePage";
export default InstantMessagePage;
