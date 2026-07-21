import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import '../styles/tutorial-font.css';

interface TutorialModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const TutorialModal: React.FC<TutorialModalProps> = ({ isOpen, onClose }) => {
  return (
    <AnimatePresence mode="wait">
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
            transition={{
              duration: 0.35,
              ease: [0.22, 1, 0.36, 1],
            }}
            onClick={(event: React.MouseEvent<HTMLDivElement>) => event.stopPropagation()}
            className="bg-white dark:bg-[#1c1c1e] rounded-[20px] w-full max-w-5xl max-h-[85vh] flex flex-col shadow-2xl overflow-hidden"
            style={{
              fontFamily:
                '"Hind Vadodara", -apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif',
            }}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-black/8 dark:border-white/10">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 bg-ios-blue rounded-full flex items-center justify-center">
                    <BookIcon className="w-5 h-5 text-white" />
                  </div>
                  <div>
                    <h2 className="text-[20px] font-semibold text-ios-gray-900 dark:text-white tracking-tight">
                      શ્રીનાથ ઑટો ટ્યુટોરિયલ
                    </h2>
                    <p className="text-[13px] text-ios-gray-500 dark:text-ios-gray-400">એપ્લિકેશન ઉપયોગ માર્ગદર્શિકા</p>
                  </div>
                </div>
                <motion.button
                  whileTap={{ scale: 0.92 }}
                  onClick={onClose}
                  className="flex items-center justify-center w-8 h-8 text-ios-gray-500 dark:text-ios-gray-400 hover:bg-ios-gray-100 dark:hover:bg-white/10 rounded-full transition-colors duration-150"
                >
                  <CloseIcon className="w-5 h-5" />
                </motion.button>
              </div>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-5 py-4" style={{ scrollBehavior: 'smooth', WebkitOverflowScrolling: 'touch' }}>
              <div className="grid gap-3 grid-cols-1 md:grid-cols-2">
                {/* Welcome */}
                <TutorialCard
                  icon={<WelcomeIcon />}
                  title="સ્વાગત છે"
                  description="શ્રીનાથ ઑટો એપ્લિકેશનમાં આપનું સ્વાગત છે. આ એપ્લિકેશન ગ્રાહકોને સરળતાથી રીમાઇન્ડર સંદેશા મોકલવા માટે બનાવવામાં આવી છે. હવે આપ એક જ જગ્યાએ બધી વિગતો સાચવી શકો છો, ટીમના દરેક સભ્ય સાથે ડેટા આપમેળે વહેંચી શકો છો અને દરેક રેકોર્ડ માટે WhatsApp તથા SMS બંને વિકલ્પો મેળવી શકો છો."
                />

                {/* Navigation */}
                <TutorialCard
                  icon={<NavigationIcon />}
                  title="નેવિગેશન"
                  description="નીચેના વિભાગો વચ્ચે સ્વિચ કરવા માટે ડાબે કે જમણે સ્વાઇપ કરો. દરેક ટેબ અલગ પ્રકારના દસ્તાવેજ માટે છે અને ઉપરથી વર્ષની પસંદગી પ્રમાણે આખું વર્ષ એક નજરમાં જોઈ શકો છો:"
                >
                  <div className="mt-3 space-y-2">
                    <FeatureItem icon={<InsuranceIcon />} text="વીમો: વાહન વીમાની વિગતો" />
                    <FeatureItem icon={<PucIcon />} text="PUC: PUC ની વિગતો" />
                    <FeatureItem icon={<FitnessIcon />} text="ફિટનેસ: ફિટનેસ પ્રમાણપત્ર" />
                    <FeatureItem icon={<RegistrationIcon />} text="નોંધણી: RC નોંધણી" />
                    <FeatureItem icon={<PendingIcon />} text="બાકી: બાકી ચુકવણીની વિગતો" />
                  </div>
                </TutorialCard>

                {/* Fill Details */}
                <TutorialCard
                  icon={<FormIcon />}
                  title="વિગતો ભરો"
                  description="કોઈપણ વિભાગમાં સંદેશ મોકલવા માટે ખાસપણે ધ્યાન આપો કે તમામ મહત્વની ફિલ્ડ સાચી રીતે ભરાય. વધુ વિગત ઉમેરશો તો યાદી સંપૂર્ણ રહે અને ટીમના અન્ય સભ્યોને પણ અપડેટ જાણ થાય:"
                >
                  <div className="mt-3 space-y-2">
                    <StepItem number={1} text="જરૂરી વિગતો ભરો (વાહન નંબર, ગ્રાહક નામ, વગેરે)." />
                    <StepItem number={2} text="કીબોર્ડ પર 'Next' અથવા 'Enter' દબાવીને આગલા ફિલ્ડ પર જાઓ અને કોઈ ફિલ્ડ ખાલી ન રહે તે તપાસો." />
                    <StepItem number={3} text="બધી વિગતો ભર્યા પછી, સંદેશ મોકલવા માટે નીચેના બટનનો ઉપયોગ કરો અને રેકોર્ડ ઑટોમેટિક રીતે સેવ થશે." />
                    <StepItem number={4} text="વિગતો સાચવ્યા પછી તમારા સહકર્મીઓ તરત જ અપડેટ જોશે, એટલે મોટાં ફેરફાર પહેલા એકવાર ચેક કરવાનું ભૂલશો નહીં." />
                  </div>
                </TutorialCard>

                {/* Dashboard Feature */}
                <TutorialCard
                  icon={<DashboardIcon />}
                  title="ડેશબોર્ડ: તરત દેખાવ સુવિઘા"
                  description="હવે એપ્લિકેશનમાં નવા ડેશબોર્ડ વિજેટ છે જે તમારી મુખ્ય મેઇટ્રિક્સ, બાકીનું મુદત અને તાજેતરના સંદેશા એક નજરે દર્શાવે છે. ડેશબોર્ડથી તમે ઝડપી ક્રિયાઓ કરી શકો છો અને અગત્યની સૂચનાઓ તરત જોઈ શકો છો."
                >
                  <div className="mt-3 space-y-2">
                    <FeatureItem icon={<SyncArrowIcon />} text="આ જ પેનલથી તાજેતરના ઉપયોગ અને સેટિંગ્સ એકસાથે જુઓ." />
                    <FeatureItem icon={<CloudIcon />} text="ડેશબોર્ડ ડેટા રિયલટાઇમમાં અપડેટ થાય છે અને ક્લિકથી ડિટેઈલ્સ ખુલશે." />
                  </div>
                </TutorialCard>

                {/* New Design Feature */}
                <TutorialCard
                  icon={<NewDesignIcon />}
                  title="નવો ડિઝાઇન અપડેટ"
                  description="એપ્લિકેશનમાં નવો, ક્લીન અને રિસ્પોન્સિવ ડિઝાઇન લાગુ કર્યો છે — ટાઇપોગ્રફી વધુ વાંચનીય, કાર્ડ્સમાં હવેનાં સ્પેસ અને વધુ સરળ નેવિગેશન."
                >
                  <div className="mt-3 space-y-2">
                    <FeatureItem icon={<ThemeIcon />} text="સુધારેલી લેઆઉટ અને ટાઇપોગ્રફી, ડેસ્કટોપ પર બે કાર્ડ પંક્તિમાં દેખાશે." />
                    <FeatureItem icon={<TemplateIcon />} text="નવાં કંપોનન્ટ્સ અને વધુ સ્પોટલાઇટ્સ સાથે વાપરવા માટે સરળ ઇન્ટરફેસ." />
                  </div>
                </TutorialCard>

                {/* Sending Messages */}
                <TutorialCard
                  icon={<SendIcon />}
                  title="સંદેશ મોકલો"
                  description="ગ્રાહકને રિમાઇન્ડર મોકલવા માટે નીચેના બટનો પસંદ કરો. સંદેશમાં આપની સહી તથા જરૂરી વિગતો આપમેળે જોડાશે, જેથી દરેક સંદેશ વ્યાવસાયિક લાગે:"
                >
                  <div className="mt-3 space-y-2">
                    <ActionButton icon={<WhatsAppIcon />} title="WhatsApp બટન" description="WhatsApp પર સંદેશ મોકલો" color="green" />
                    <ActionButton icon={<MessageIcon />} title="Message બટન" description="SMS મોકલો" color="blue" />
                  </div>
                  <div className="mt-3 p-3 rounded-[12px] bg-ios-gray-50 dark:bg-white/5">
                    <p className="text-[13px] text-ios-gray-600 dark:text-ios-gray-400 leading-relaxed">
                      <span className="font-semibold text-ios-gray-900 dark:text-white">નોંધ:</span> સંદેશમાં આપોઆપ ગ્રાહક નામ, વાહન નંબર અને અન્ય વિગતો દાખલ થશે.
                    </p>
                  </div>
                </TutorialCard>

                {/* Keyboard Handling */}
                <TutorialCard
                  icon={<KeyboardIcon />}
                  title="કીબોર્ડ અને સ્ક્રોલિંગ"
                  description="જ્યારે તમે કોઈ ફિલ્ડમાં લખવાનું શરૂ કરશો, ત્યારે કીબોર્ડ ખુલશે અને ફોર્મ આપમેળે સ્ક્રોલ થશે જેથી તમે બધી વિગતો સરળતાથી ભરી શકો. ડેસ્કટોપ પર પણ આ ફોર્મ લાઇટવેઇટ રહે છે અને તમામ કીબોર્ડ શોર્ટકટને સપોર્ટ કરે છે."
                />

                  {/* New Feature: Branch Ledger Cloud Sync */}
                  <TutorialCard
                    icon={<LedgerSyncIcon />}
                    title="નવી સુવિધા: બ્રાન્ચ લેજર ક્લાઉડ સિંક"
                    description="બ્રાન્ચ લેજરના બાકી અને નોટિસ રેકોર્ડ હવે ક્લાઉડમાં સિંક થાય છે તેથી તમારી ટીમના બધા સભ્યો એકસમાન માહિતી જોઈ શકે છે. અનલાઇન થાય ત્યારે સુધારાઓ આપમેળે અપલોડ થાય છે અને અન્ય ડિવાઇસ પર તરત ઉપલબ્ધ થાય છે."
                  >
                    <div className="mt-3 space-y-2">
                      <FeatureItem icon={<SyncArrowIcon />} text="બ્રાન્ચ લેજર એન્ટ્રી ઉમેરો અથવા સંપાદિત કરો અને તે સર્વર પર અપલોડ થશે." />
                      <FeatureItem icon={<ShieldIcon />} text="ફાયરસ્ટોર નિયમો દ્વારા ડેટા સુરક્ષિત રહે છે; માત્ર શેર કરેલા એકાઉન્ટથી જ ઍક્સેસ મળશે." />
                      <FeatureItem icon={<CloudIcon />} text="કોઈપણ પ્રોબ્લેમ માટે સેટિંગ્સમાંથી મેન્યુઅલ રિફ્રેશ અને મેન્યુઅલ સિંક વિકલ્પ ઉપલબ્ધ છે." />
                    </div>
                  </TutorialCard>

                <TutorialCard
                  icon={<ShortcutIcon />}
                  title="કીબોર્ડ શૉર્ટકટ્સ"
                  description="ડેસ્કટોપ પર ઝડપથી કાર્ય કરવા માટે નીચેના શૉર્ટકટ્સ યાદ રાખો:"
                >
                  <div className="mt-3 space-y-2">
                    <ShortcutItem combo="Ctrl + N" text="ક્યાંયથી પણ નવો રેકોર્ડ તરત ખોલો; જરૂર પડે તો એપ રેકોર્ડ મોડમાં આપમેળે જાય છે." />
                    <ShortcutItem combo="Ctrl + S" text="રેકોર્ડ ફોર્મ ખુલ્લું હોય ત્યારે વિગતો વગરની વિલંબ સેવ કરો." />
                    <ShortcutItem combo="Ctrl + Tab" text="વીમો → PUC → ફિટનેસ જેવી વિભાગોની યાદીમાં આગળ વધો." />
                    <ShortcutItem combo="Ctrl + Shift + Tab" text="પૂર્વના વિભાગ પર પરત ફરીને નોંધો તપાસો." />
                    <ShortcutItem combo="Ctrl + F" text="સર્ચ બારમાં ફોકસ કરીને વાહન અથવા ગ્રાહક ઝડપથી શોધો." />
                  </div>
                </TutorialCard>

                {/* Sync */}
                <TutorialCard
                  icon={<SyncIcon />}
                  title="ડેટા સિંક અને શેરિંગ"
                  description="બધા કર્મચારીઓ એક જ ગૂગલ ખાતા સાથે સાઇન ઇન કરે છે એટલે તમામ ફોનોમાં ડેટા એકસરખો રહે. ઈન્ટરનેટ મળતા જ નવા રેકોર્ડ Firebase પર અપલોડ થાય છે અને ઑફલાઇન ફેરફારો પછીથી આપમેળે અપડેટ થાય છે."
                >
                  <div className="mt-3 space-y-2">
                    <FeatureItem icon={<SyncArrowIcon />} text={'સ્ટેટસ બારમાં "Synced" દેખાવાથી સ્પષ્ટ થાય છે કે બધી માહિતી નવીનતમ છે.'} />
                    <FeatureItem icon={<ShieldIcon />} text="FireStore સુરક્ષા નિયમો દ્વારા ડેટા માત્ર તમારી ટીમ માટે જ ઉપલબ્ધ રહે છે." />
                    <FeatureItem icon={<CloudIcon />} text="બેકઅપને લઇને ચિંતા કરવાની જરૂર નથી – બધા રેકોર્ડ ક્લાઉડમાં સલામત રહે છે." />
                  </div>
                </TutorialCard>

                {/* New Feature: Manual Refresh */}
                <TutorialCard
                  icon={<SyncIcon />}
                  title="નવી સુવિધા: રીફ્રેશ વર્ષના ડેટા"
                  description="હવે તમે સેટિંગ્સમાંથી 'Refresh Year Data' બટન દબાવીને સર્વર પરથી નવીનતમ વર્ષના ડેટાને મેન્યુઅલી ખીંચી શકો છો. આ ખાસ કરીને જ્યારે નવી ડિવાઇસ પર એપ્લિકેશન ઇન્સ્ટોલ કરો ત્યારે કામ આવે છે." 
                >
                  <div className="mt-3 space-y-2">
                    <FeatureItem icon={<SyncArrowIcon />} text="સેટિંગ્સ > Refresh Year Data પર જાઓ અને બટન દબાવો." />
                    <FeatureItem icon={<SyncArrowIcon />} text="પ્રોસેસ દરમિયાન પ્રગતિ બતાવશે અને પૂર્ણ થવા પર સૂચના આપશે." />
                    <FeatureItem icon={<SyncArrowIcon />} text="આ રિફ્રેશ ફક્ત વર્ષના ડેટાને અપડેટ કરશે; સ્માર્ટફોનના અન્ય આઇકોન/સેટિંગ્સ પર કોઈ ફેરફાર નહીં થાય." />
                  </div>
                </TutorialCard>

                {/* Settings */}
                <TutorialCard
                  icon={<SettingsIconContent />}
                  title="સેટિંગ્સ"
                  description="સેટિંગ્સ પેજમાં તમે કરી શકો:"
                >
                  <div className="mt-3 space-y-2">
                    <FeatureItem icon={<ThemeIcon />} text="થીમ બદલો (લાઇટ/ડાર્ક/સિસ્ટમ)" />
                    <FeatureItem icon={<TemplateIcon />} text="સંદેશ ટેમ્પલેટ્સ કસ્ટમાઇઝ કરો" />
                    <FeatureItem icon={<CompanyIcon />} text="વીમા કંપનીઓ મેનેજ કરો" />
                    <FeatureItem icon={<YearIcon />} text="વર્ષ મેનેજમેન્ટ" />
                    <FeatureItem icon={<BackupIcon />} text="બેકઅપ અને રિસ્ટોર ડેટા" />
                  </div>
                </TutorialCard>

                {/* Contact */}
                <div className="rounded-[16px] bg-ios-blue/10 dark:bg-ios-blue/20 p-4 border border-ios-blue/20 dark:border-ios-blue/30 md:col-span-2">
                  <div className="text-center">
                    <div className="inline-flex items-center justify-center w-10 h-10 bg-ios-blue rounded-full mb-3">
                      <PhoneIcon className="w-5 h-5 text-white" />
                    </div>
                    <h3 className="text-[17px] font-semibold text-ios-gray-900 dark:text-white mb-2">સંપર્ક</h3>
                    <p className="text-[14px] text-ios-gray-600 dark:text-ios-gray-400 mb-3">
                      મદદ અથવા સપોર્ટ માટે સંપર્ક કરો:
                    </p>
                    <div className="space-y-1 text-[15px]">
                      <p className="font-semibold text-ios-gray-900 dark:text-white">શ્રીનાથ ઑટો એડવાઇઝર</p>
                      <p className="text-ios-blue font-medium">Mo. 98245 66262</p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="px-5 py-4 border-t border-black/8 dark:border-white/10">
              <motion.button whileTap={{ scale: 0.97 }} onClick={onClose} className="w-full ios-btn-primary">
                સમજાયું
              </motion.button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

interface TutorialCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
}

interface TutorialCardProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  children?: React.ReactNode;
  className?: string;
}

const TutorialCard: React.FC<TutorialCardProps> = ({ icon, title, description, children, className }) => (
  <div className={`rounded-[16px] bg-white dark:bg-[#2c2c2e] border border-black/8 dark:border-white/10 p-4 ${className ?? ''}`}>
    <div className="flex gap-3">
      <div className="flex-shrink-0 w-9 h-9 bg-ios-blue/10 dark:bg-ios-blue/20 rounded-full flex items-center justify-center text-ios-blue">
        {icon}
      </div>
      <div className="flex-1">
        <h3 className="text-[17px] font-semibold text-ios-gray-900 dark:text-white mb-1.5">{title}</h3>
        <p className="text-[15px] text-ios-gray-600 dark:text-ios-gray-400 leading-relaxed">{description}</p>
        {children}
      </div>
    </div>
  </div>
);

interface FeatureItemProps {
  icon: React.ReactNode;
  text: string;
}

const FeatureItem: React.FC<FeatureItemProps> = ({ icon, text }) => (
  <div className="flex items-center gap-2.5">
    <div className="flex-shrink-0 w-6 h-6 text-ios-blue">{icon}</div>
    <p className="text-[15px] text-ios-gray-700 dark:text-ios-gray-300 leading-relaxed">{text}</p>
  </div>
);

interface StepItemProps {
  number: number;
  text: string;
}

const StepItem: React.FC<StepItemProps> = ({ number, text }) => (
  <div className="flex gap-2.5">
    <div className="flex-shrink-0 w-6 h-6 rounded-full bg-ios-blue/15 dark:bg-ios-blue/25 flex items-center justify-center">
      <span className="text-[13px] font-semibold text-ios-blue">{number}</span>
    </div>
    <p className="text-[15px] text-ios-gray-700 dark:text-ios-gray-300 leading-relaxed">{text}</p>
  </div>
);

interface ActionButtonProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  color: 'green' | 'blue';
}

const ActionButton: React.FC<ActionButtonProps> = ({ icon, title, description, color }) => {
  const colorClasses =
    color === 'green'
      ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800/30'
      : 'bg-blue-50 dark:bg-blue-900/20 border-blue-200 dark:border-blue-800/30';

  const iconBg = color === 'green' ? 'bg-green-500' : 'bg-ios-blue';

  return (
    <div className={`flex items-center gap-3 p-3 rounded-[12px] border ${colorClasses}`}>
      <div className={`flex-shrink-0 w-8 h-8 ${iconBg} rounded-full flex items-center justify-center`}>{icon}</div>
      <div>
        <p className="text-[15px] font-semibold text-ios-gray-900 dark:text-white">{title}</p>
        <p className="text-[13px] text-ios-gray-600 dark:text-ios-gray-400">{description}</p>
      </div>
    </div>
  );
};

interface ShortcutItemProps {
  combo: string;
  text: string;
}

const ShortcutItem: React.FC<ShortcutItemProps> = ({ combo, text }) => (
  <div className="flex items-start gap-3">
    <span className="min-w-[84px] rounded-[10px] border border-ios-gray-200 bg-ios-gray-50 px-2.5 py-1 text-[13px] font-semibold text-ios-gray-800 dark:border-white/15 dark:bg-white/10 dark:text-white">
      {combo}
    </span>
    <p className="text-[14px] text-ios-gray-700 dark:text-ios-gray-300 leading-relaxed">{text}</p>
  </div>
);

const CloseIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2.5}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
  </svg>
);

const BookIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
  </svg>
);

const WelcomeIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M14.828 14.828a4 4 0 01-5.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const NavigationIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
  </svg>
);

const InsuranceIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
  </svg>
);

const PucIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
  </svg>
);

const FitnessIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4M7.835 4.697a3.42 3.42 0 001.946-.806 3.42 3.42 0 014.438 0 3.42 3.42 0 001.946.806 3.42 3.42 0 013.138 3.138 3.42 3.42 0 00.806 1.946 3.42 3.42 0 010 4.438 3.42 3.42 0 00-.806 1.946 3.42 3.42 0 01-3.138 3.138 3.42 3.42 0 00-1.946.806 3.42 3.42 0 01-4.438 0 3.42 3.42 0 00-1.946-.806 3.42 3.42 0 01-3.138-3.138 3.42 3.42 0 00-.806-1.946 3.42 3.42 0 010-4.438 3.42 3.42 0 00.806-1.946 3.42 3.42 0 013.138-3.138z" />
  </svg>
);

const RegistrationIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
  </svg>
);

const PendingIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
  </svg>
);

const FormIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
  </svg>
);

const SendIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
  </svg>
);

const DashboardIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 13h8V3H3v10zM13 21h8V11h-8v10zM13 3v6h8" />
  </svg>
);

const NewDesignIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7h18M3 12h18M3 17h18" />
  </svg>
);

const WhatsAppIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" className="text-white">
    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z" />
  </svg>
);

const MessageIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="text-white">
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
  </svg>
);

const KeyboardIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
  </svg>
);

const ShortcutIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 7h2a3 3 0 013 3v4a3 3 0 01-3 3H7a3 3 0 01-3-3v-1" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M17 7h-2a3 3 0 00-3 3v4a3 3 0 003 3h2a3 3 0 003-3v-1" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 7V6a3 3 0 013-3h0a3 3 0 013 3v1" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M17 7V6a3 3 0 00-3-3h0a3 3 0 00-3 3v1" />
  </svg>
);

const SyncIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 9a7 7 0 0112-3l2 2M19 15a7 7 0 01-12 3l-2-2" />
  </svg>
);

const LedgerSyncIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <rect x="3" y="5" width="14" height="14" rx="2" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 9h6M7 13h6M7 17h6" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M19 9v6" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M16 6l3 3-3 3" />
  </svg>
);

const SyncArrowIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h5M20 20v-5h-5" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M5 9a7 7 0 0112-3l2 2M19 15a7 7 0 01-12 3l-2-2" />
  </svg>
);

const ShieldIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4" />
  </svg>
);

const CloudIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 15a4 4 0 014-4h1.26A5.978 5.978 0 0114 7a6 6 0 015.917 5.036A4.5 4.5 0 0118.5 21h-11A4.5 4.5 0 013 16.5" />
  </svg>
);

const SettingsIconContent = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
  </svg>
);

const ThemeIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
  </svg>
);

const TemplateIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
  </svg>
);

const CompanyIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
  </svg>
);

const YearIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
  </svg>
);

const BackupIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
  </svg>
);

const PhoneIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg className={className} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
  </svg>
);

export default TutorialModal;
