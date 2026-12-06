import { useEffect, useMemo, useRef, useState } from 'react';
import { MessageSquare, RotateCcw, Building2, Sparkles, Check, Undo2, AlertCircle } from 'lucide-react';
import {
  BRANCHES,
  BRANCH_SIGNATURES,
  DEFAULT_TEMPLATES,
  type BranchId,
  type BranchSignatureMap,
  type MessageTemplate,
  type RecordType,
} from '../../types';
import {
  TEMPLATE_CATEGORY_META,
  TEMPLATE_VARIABLES,
  formatMessagePreviewText,
  parseWhatsAppInlineSegments,
  resolveMessageTemplate,
} from '../../utils/template';

export interface ConfirmActionOptions {
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
}

interface Props {
  activeBranch: BranchId;
  messageTemplates: MessageTemplate;
  branchSignatures?: BranchSignatureMap;
  onSaveAll: (nextTemplates: MessageTemplate, nextBranchSignatures: BranchSignatureMap) => void;
  onRequestConfirm?: (
    title: string,
    message: string,
    onConfirm: () => void,
    options?: ConfirmActionOptions,
  ) => void;
  onShowAlert?: (title: string, message: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  compact?: boolean;
}

function normalizeSignatures(
  templatesSigMap: BranchSignatureMap | undefined,
): Record<BranchId, string> {
  return {
    jamkandorna:
      typeof templatesSigMap?.jamkandorna === 'string' && templatesSigMap.jamkandorna.trim() !== ''
        ? templatesSigMap.jamkandorna
        : BRANCH_SIGNATURES.jamkandorna,
    dhoraji:
      typeof templatesSigMap?.dhoraji === 'string' && templatesSigMap.dhoraji.trim() !== ''
        ? templatesSigMap.dhoraji
        : BRANCH_SIGNATURES.dhoraji,
  };
}

export default function MessageTemplatesCustomizer({
  activeBranch,
  messageTemplates,
  branchSignatures,
  onSaveAll,
  onRequestConfirm,
  onShowAlert,
  onDirtyChange,
  compact = false,
}: Props) {
  const [selectedCategory, setSelectedCategory] = useState<RecordType>('insurance');
  const [selectedBranch, setSelectedBranch] = useState<BranchId>(activeBranch);
  const templateRef = useRef<HTMLTextAreaElement>(null);

  const savedTemplates = useMemo<MessageTemplate>(
    () => ({ ...DEFAULT_TEMPLATES, ...messageTemplates }),
    [messageTemplates],
  );
  const savedSignatures = useMemo(
    () => normalizeSignatures(branchSignatures),
    [branchSignatures],
  );

  const [draftTemplates, setDraftTemplates] = useState<MessageTemplate>(() => savedTemplates);
  const [draftSignatures, setDraftSignatures] = useState<Record<BranchId, string>>(() => savedSignatures);

  const changedItems = useMemo(() => {
    const items: string[] = [];
    for (const cat of TEMPLATE_CATEGORY_META) {
      if ((draftTemplates[cat.id] ?? '') !== (savedTemplates[cat.id] ?? '')) {
        items.push(`${cat.label} template`);
      }
    }
    for (const b of BRANCHES) {
      if ((draftSignatures[b.id] ?? '') !== (savedSignatures[b.id] ?? '')) {
        items.push(`${b.name} signature`);
      }
    }
    return items;
  }, [draftTemplates, savedTemplates, draftSignatures, savedSignatures]);

  const isDirty = changedItems.length > 0;

  useEffect(() => {
    onDirtyChange?.(isDirty);
  }, [isDirty, onDirtyChange]);

  // Keep draft synced with external updates (e.g. cloud sync / backup restore) only when untouched.
  const isDirtyRef = useRef(isDirty);
  isDirtyRef.current = isDirty;
  useEffect(() => {
    if (!isDirtyRef.current) {
      setDraftTemplates(savedTemplates);
    }
  }, [savedTemplates]);
  useEffect(() => {
    if (!isDirtyRef.current) {
      setDraftSignatures(savedSignatures);
    }
  }, [savedSignatures]);

  const currentTemplate = resolveMessageTemplate(draftTemplates, selectedCategory);
  const isDefaultTemplate = currentTemplate === DEFAULT_TEMPLATES[selectedCategory];

  const currentSignature = draftSignatures[selectedBranch] ?? BRANCH_SIGNATURES[selectedBranch];
  const isDefaultSignature = currentSignature === BRANCH_SIGNATURES[selectedBranch];

  const previewText = formatMessagePreviewText({
    template: currentTemplate,
    type: selectedCategory,
    signature: currentSignature,
    amount: selectedCategory === 'pending' ? '1,500' : '',
  });
  const previewSegments = parseWhatsAppInlineSegments(previewText);

  const updateDraftTemplate = (type: RecordType, value: string) => {
    setDraftTemplates((prev) => ({
      ...prev,
      [type]: value,
    }));
  };

  const updateDraftSignature = (branchId: BranchId, value: string) => {
    setDraftSignatures((prev) => ({
      ...prev,
      [branchId]: value,
    }));
  };

  const insertToken = (token: string) => {
    const el = templateRef.current;
    if (!el) {
      updateDraftTemplate(
        selectedCategory,
        `${currentTemplate}${currentTemplate.endsWith(' ') ? '' : ' '}${token}`,
      );
      return;
    }
    const start = el.selectionStart ?? currentTemplate.length;
    const end = el.selectionEnd ?? start;
    const nextValue = currentTemplate.slice(0, start) + token + currentTemplate.slice(end);
    updateDraftTemplate(selectedCategory, nextValue);
    window.requestAnimationFrame(() => {
      if (!templateRef.current) return;
      templateRef.current.focus();
      const caret = start + token.length;
      templateRef.current.setSelectionRange(caret, caret);
    });
  };

  const runConfirm = (
    title: string,
    message: string,
    action: () => void,
    options?: ConfirmActionOptions,
  ) => {
    if (onRequestConfirm) {
      onRequestConfirm(title, message, action, options);
    } else {
      action();
    }
  };

  const handleResetCategoryClick = () => {
    const catLabel = TEMPLATE_CATEGORY_META.find((c) => c.id === selectedCategory)?.label || selectedCategory;
    runConfirm(
      'Reset Category Template?',
      `Replace your ${catLabel} draft with the default Gujarati template? Click Save Changes afterward to apply it.`,
      () => {
        updateDraftTemplate(selectedCategory, DEFAULT_TEMPLATES[selectedCategory]);
      },
      { confirmText: 'Reset Draft', cancelText: 'Keep Draft' },
    );
  };

  const handleResetSignatureClick = () => {
    const branchLabel = BRANCHES.find((b) => b.id === selectedBranch)?.name || selectedBranch;
    runConfirm(
      'Reset Branch Signature?',
      `Restore the default ${branchLabel} signature in your draft? Click Save Changes afterward to apply it.`,
      () => {
        updateDraftSignature(selectedBranch, BRANCH_SIGNATURES[selectedBranch]);
      },
      { confirmText: 'Reset Draft', cancelText: 'Keep Draft' },
    );
  };

  const handleDiscardClick = () => {
    if (!isDirty) return;
    runConfirm(
      'Discard Unsaved Changes?',
      `Revert your edits (${changedItems.join(', ')}) back to the last saved templates?`,
      () => {
        setDraftTemplates(savedTemplates);
        setDraftSignatures(savedSignatures);
      },
      { confirmText: 'Discard Changes', cancelText: 'Keep Editing', destructive: true },
    );
  };

  const handleSaveClick = () => {
    if (!isDirty) return;
    const emptyCat = TEMPLATE_CATEGORY_META.find((cat) => !draftTemplates[cat.id]?.trim());
    if (emptyCat) {
      onShowAlert?.(
        'Empty Template Not Allowed',
        `Please enter a message for ${emptyCat.label} or reset it to default before saving.`,
      );
      setSelectedCategory(emptyCat.id);
      return;
    }

    runConfirm(
      'Save Template Changes?',
      `Apply updates to: ${changedItems.join(', ')}? All future WhatsApp & SMS reminders will use these updated templates.`,
      () => {
        const cleanedSignatures: BranchSignatureMap = {};
        for (const b of BRANCHES) {
          const val = draftSignatures[b.id] ?? '';
          if (val.trim() !== '' && val !== BRANCH_SIGNATURES[b.id]) {
            cleanedSignatures[b.id] = val;
          }
        }
        onSaveAll({ ...DEFAULT_TEMPLATES, ...draftTemplates }, cleanedSignatures);
      },
      { confirmText: 'Save Changes', cancelText: 'Cancel' },
    );
  };

  return (
    <div className={`msg-customizer ${compact ? 'is-compact' : ''}`}>
      {/* Category selector */}
      <div className="msg-customizer-block">
        <div className="msg-customizer-head">
          <span className="msg-customizer-label">Category template</span>
          {!isDefaultTemplate && (
            <button
              type="button"
              className="msg-reset-pill"
              onClick={handleResetCategoryClick}
            >
              <RotateCcw size={12} />
              <span>Reset template</span>
            </button>
          )}
        </div>
        <div className="msg-category-pills" role="tablist" aria-label="Message template category">
          {TEMPLATE_CATEGORY_META.map((cat) => {
            const active = selectedCategory === cat.id;
            const catModified = (draftTemplates[cat.id] ?? '') !== (savedTemplates[cat.id] ?? '');
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`msg-category-pill ${active ? 'is-active' : ''}`}
                onClick={() => setSelectedCategory(cat.id)}
              >
                <span>{cat.label}</span>
                {catModified && <i className="msg-modified-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Variable insert chips + textarea */}
      <div className="msg-customizer-block">
        <div className="msg-var-row" aria-label="Insert template placeholder">
          {TEMPLATE_VARIABLES.filter((v) => v.token !== '[Amount]' || selectedCategory === 'pending').map(
            (chip) => (
              <button
                key={chip.token}
                type="button"
                className="msg-var-chip"
                onClick={() => insertToken(chip.token)}
                title={`Insert ${chip.token}`}
              >
                <Sparkles size={11} />
                <span>{chip.label}</span>
              </button>
            ),
          )}
        </div>
        <textarea
          ref={templateRef}
          rows={compact ? 4 : 4}
          lang="gu"
          className="msg-template-textarea"
          value={currentTemplate}
          onChange={(e) => updateDraftTemplate(selectedCategory, e.target.value)}
          placeholder="Enter Gujarati or English message template..."
        />
      </div>

      {/* Per-branch signature editor */}
      <div className="msg-customizer-block">
        <div className="msg-customizer-head">
          <span className="msg-customizer-label">
            <Building2 size={13} />
            <span>Branch signature</span>
          </span>
          {!isDefaultSignature && (
            <button
              type="button"
              className="msg-reset-pill"
              onClick={handleResetSignatureClick}
            >
              <RotateCcw size={12} />
              <span>Reset signature</span>
            </button>
          )}
        </div>
        <div className="msg-branch-pills" role="tablist" aria-label="Select branch signature">
          {BRANCHES.map((b) => {
            const active = selectedBranch === b.id;
            const branchModified = (draftSignatures[b.id] ?? '') !== (savedSignatures[b.id] ?? '');
            return (
              <button
                key={b.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`msg-category-pill ${active ? 'is-active' : ''}`}
                onClick={() => setSelectedBranch(b.id)}
              >
                <span>
                  {b.name}
                  {b.id === activeBranch ? ' (Active)' : ''}
                </span>
                {branchModified && <i className="msg-modified-dot" aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <textarea
          rows={3}
          lang="gu"
          className="msg-template-textarea msg-signature-textarea"
          value={currentSignature}
          onChange={(e) => updateDraftSignature(selectedBranch, e.target.value)}
          placeholder="Branch signature & contact phone numbers..."
        />
      </div>

      {/* Live WhatsApp Preview */}
      <div className="msg-preview-card" aria-label="Live message preview">
        <div className="msg-preview-head">
          <MessageSquare size={14} />
          <span>Live WhatsApp Preview · {BRANCHES.find((b) => b.id === selectedBranch)?.name}</span>
        </div>
        <div className="msg-preview-bubble" lang="gu">
          {previewSegments.map((seg, idx) =>
            seg.bold ? (
              <strong key={idx}>{seg.text}</strong>
            ) : (
              <span key={idx}>{seg.text}</span>
            ),
          )}
        </div>
      </div>

      {/* Verification Save / Discard Action Bar */}
      <div className={`msg-save-bar ${isDirty ? 'is-dirty' : ''}`} role="region" aria-label="Template changes actions">
        <div className="msg-save-status">
          {isDirty ? (
            <>
              <AlertCircle size={14} className="text-[#ff9500] flex-none" />
              <span>
                Unsaved changes ({changedItems.length})
              </span>
            </>
          ) : (
            <>
              <Check size={14} className="text-[#34c759] flex-none" />
              <span>All changes saved</span>
            </>
          )}
        </div>
        <div className="msg-save-actions">
          <button
            type="button"
            className="msg-discard-btn"
            disabled={!isDirty}
            onClick={handleDiscardClick}
          >
            <Undo2 size={13} />
            <span>Discard</span>
          </button>
          <button
            type="button"
            className="msg-save-btn"
            disabled={!isDirty}
            onClick={handleSaveClick}
          >
            <Check size={14} />
            <span>Save Changes</span>
          </button>
        </div>
      </div>
    </div>
  );
}
