import type { LiveTourStep } from '../components/LiveTourOverlay';

export const mobileLiveTourSteps: LiveTourStep[] = [
  {
    id: 'tour-mobile-navigation',
    chapter: 'શરૂઆત',
    page: 'record',
    title: 'તમારું કામ, એક જગ્યાએ',
    description:
      'ઉપરના મેનુમાંથી ડેશબોર્ડ, રેકોર્ડ, મેસેજ, પેન્ડિંગ પોલિસી, બ્રાન્ચ હિસાબ, સૂચનાઓ અને સેટિંગ્સ ખોલો. બંધ કરવા બહાર ટૅપ કરો અથવા મેનુ જમણે સરકાવો.',
    placement: 'bottom',
  },
  {
    id: 'tour-mobile-tabs',
    chapter: 'રેકોર્ડ',
    page: 'record',
    title: 'રેકોર્ડની કેટેગરી',
    description:
      'નીચેના બારમાંથી વીમો, PUC, ફિટનેસ, રજિસ્ટ્રેશન અથવા પેન્ડિંગ પસંદ કરો. પસંદ કરેલી કેટેગરી વાદળી દેખાય છે.',
    placement: 'top',
  },
  {
    id: 'tour-record-search',
    chapter: 'રેકોર્ડ',
    page: 'record',
    title: 'ઝડપી શોધ, ₹ જમા અને સીધી કાર્યવાહી',
    description:
      'નીચે નામ, વાહન કે મોબાઇલ નંબરથી શોધો. રેકોર્ડ પર ટૅપ કરીને સુધારો કે થોડી વાર દબાવી પૂર્વાવલોકન જુઓ. બાકી રકમ (Pending Due) માં ગોળ ₹ બટનથી 50% / 100% હપ્તો (Cash / UPI / Bank) જમા કરી WhatsApp રસીદ મોકલો, અને SMS કે WhatsApp બટન વાપરો.',
    placement: 'top',
  },
  {
    id: 'tour-add-record',
    chapter: 'રેકોર્ડ',
    page: 'record',
    title: 'નવો રેકોર્ડ ઉમેરો',
    description:
      'પ્લસ બટનથી ફોર્મ ખોલો. જરૂરી વિગતો ભરીને સેવ કરો. અધૂરી માહિતી હોય તો તે ફીલ્ડની નીચે સૂચના દેખાશે. ફોર્મ કે પોપઅપ ઉપરથી નીચે સરકાવીને પણ બંધ કરી શકાય છે.',
    placement: 'top',
  },
  {
    id: 'tour-pending-mobile',
    chapter: 'પેન્ડિંગ પોલિસી',
    page: 'pending',
    title: 'નવી પોલિસી ઇન્ટેક',
    description:
      'ડેસ્કટોપ દ્વારા સ્કેન થયેલી નવી વીમા પોલિસી અહીં દેખાશે. વાહન નંબર, મોડેલ અને મુદત આપોઆપ આવી જશે; ફક્ત 10 અંકનો મોબાઇલ નંબર લખીને Approve કરો એટલે રેકોર્ડમાં સેવ થઈ જશે. Auto-approve ચાલુ હોય તો રિન્યુઅલનો મોબાઇલ નંબર આપમેળે લેવાઈ જાય છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-branch-ledger-mobile',
    chapter: 'બ્રાન્ચ હિસાબ',
    page: 'ledger',
    title: 'જામકંડોરણા ↔ ધોરાજી બ્રાન્ચ લેજર',
    description:
      'બંને શાખા વચ્ચે બાકી હિસાબ (+ જામકંડોરણા લેશે, - ધોરાજી લેશે, ₹0 ચુકતે) અહીં જુઓ. દરેક એન્ટ્રીમાં અસલ Entry Date અને ચુકતે થયેલી Settled Date બંને સચવાય છે. નીચે + બટનથી નવી એન્ટ્રી ઉમેરો અને Settle થી ચુકતે તારીખ સેવ કરો.',
    placement: 'bottom',
  },
  {
    id: 'tour-message-form',
    chapter: 'મેસેજ',
    page: 'instant',
    title: 'રિમાઇન્ડર તૈયાર કરો',
    description:
      'ક્લાયન્ટ અને વાહનની વિગતો ભરો. WhatsApp અથવા SMS પસંદ કરતાં પહેલાં જરૂરી ફીલ્ડની તપાસ થાય છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-message-preview',
    chapter: 'મેસેજ',
    page: 'instant',
    title: 'મોકલતા પહેલાં વાંચો',
    description:
      'તમારો ગુજરાતી મેસેજ અહીં જુઓ. સેવ કરેલું ટેમ્પ્લેટ અને સહી આપમેળે ઉમેરાય છે.',
    placement: 'top',
  },
  {
    id: 'tour-dashboard-metrics',
    chapter: 'ઓવરવ્યૂ',
    page: 'dashboard',
    title: 'આજના કામની સ્થિતિ અને કોલ લિસ્ટ',
    description:
      'કુલ રેકોર્ડ, સેટિંગ્સ મુજબ આગામી મુદત અને બાકી ફી જુઓ. કેટેગરી પર ટૅપ કરીને રેકોર્ડ ખોલો, રિમાઇન્ડર યાદી જુઓ અથવા વોટ્સએપ વગરના ગ્રાહકોના Calling List માંથી કોલ કરીને પૂર્ણ (✓) કરો. Android પર ફોનની Light/Dark થીમ મુજબ 10 હોમ સ્ક્રીન વિજેટ્સ પણ ઉપલબ્ધ છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-notifications-list',
    chapter: 'સૂચનાઓ',
    page: 'notifications',
    title: 'બાકી રિમાઇન્ડર',
    description:
      'મુદત પ્રમાણે ગોઠવેલી સૂચનાઓમાં શોધો, ફિલ્ટર કરો અથવા વિભાગ ખોલો. Sent ટૅબમાં મોકલાયેલા મેસેજનો ઇતિહાસ છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-account',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'એકાઉન્ટ અને સિંક',
    description:
      'ડેટાબેઝનું કનેક્શન અને છેલ્લી સિંક જુઓ. જરૂર પડે ત્યારે સિંક અથવા રિફ્રેશ કરો. ઓફલાઇન હોવા છતાં સ્થાનિક રેકોર્ડ ઉપલબ્ધ રહે છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-branch',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'ઓફિસ બ્રાન્ચ બદલો',
    description:
      'જામકંડોરણા અથવા ધોરાજી બ્રાન્ચ પસંદ કરો. દરેક બ્રાન્ચના ગ્રાહક રેકોર્ડ, કાર્ય વર્ષ અને સૂચનાઓ સંપૂર્ણપણે અલગ અને સુરક્ષિત રહે છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-notifications',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'નોટિફિકેશન અને રીમાઇન્ડર અવધિ',
    description:
      'મુદત પૂરી થવાના કેટલા દિવસ પહેલાં (3d, 7d, 15d અથવા 30d) ચેતવણી અને લોકલ ફોન નોટિફિકેશન બતાવવી તે અહીંથી સેટ કરો.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-appearance',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'થીમ અને અક્ષરોનું કદ',
    description:
      'Light, Dark અથવા System થીમ સાથે વાંચનમાં સરળ રહે તેવું અક્ષરોનું કદ (Default કે Large) અહીંથી પસંદ કરો.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-startup',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'શરૂઆતની સ્ક્રીન અને કેટેગરી',
    description:
      'એપ ખૂલતાં જ પહેલી કઈ સ્ક્રીન (Overview, Records, Pending, Notifications કે Messages) અને કઈ મૂળ કેટેગરી ખૂલે તે અહીંથી નક્કી કરો.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-templates',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'સંદેશાના ટેમ્પ્લેટ અને બ્રાન્ચ સહી',
    description:
      'Customize Templates ખોલીને દરેક કેટેગરીનો સંદેશ, બ્રાન્ચની સહી અને લાઇવ WhatsApp પ્રિવ્યૂ સુધારો. ભૂલથી ફેરફાર ન થાય તે માટે Save Changes કે Discard ની પુષ્ટિ પછી જ બદલાવ લાગુ થાય છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-year',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'વર્ષ, Auto-approve અને કંપનીઓ',
    description:
      'કામનું વર્ષ પસંદ કરો કે ઉમેરો (ડેસ્કટોપમાં લિંક કરેલ ફોલ્ડરનું નામ પણ અહીં દેખાય છે). નીચે Auto-approve renewals અને 4 પછી View All / Show Less વાળી વીમા કંપનીઓની યાદી છે.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-data',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'Recently Deleted, બેકઅપ અને PDF રિપોર્ટ',
    description:
      'કાઢેલા રેકોર્ડ કે ₹0 ચુકતે થયેલી બાકી રકમ 30 દિવસ સુધી Recently deleted માંથી પાછા મેળવો (Restore). અહીંથી બંને બ્રાન્ચનો JSON બેકઅપ લો, ફાઇલમાંથી રિસ્ટોર કરો અથવા કેટેગરી કાર્ડ પસંદ કરીને PDF રિપોર્ટ બનાવો.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-about',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'એપ અપડેટ અને રિલીઝ નોંધો',
    description:
      'Check for updates પર ટૅપ કરીને નવું Android અપડેટ (.apk) અને તેની રિલીઝ નોંધો સીધા એપમાં તપાસી તથા ડાઉનલોડ કરી શકો છો.',
    placement: 'top',
  },
  {
    id: 'tour-settings-help',
    chapter: 'મદદ',
    page: 'settings',
    title: 'માર્ગદર્શિકા અને ટૂર',
    description:
      'જ્યારે જરૂર પડે ત્યારે આ ટૂર અને ગુજરાતી માર્ગદર્શિકા સેટિંગ્સમાંથી ફરી ખોલી શકો છો.',
    placement: 'top',
  },
];
