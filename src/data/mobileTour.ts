import type { LiveTourStep } from '../components/LiveTourOverlay';

export const mobileLiveTourSteps: LiveTourStep[] = [
  {
    id: 'tour-mobile-navigation',
    chapter: 'શરૂઆત',
    page: 'record',
    title: 'તમારું કામ, એક જગ્યાએ',
    description:
      'ઉપરના મેનુમાંથી ડેશબોર્ડ, રેકોર્ડ, મેસેજ, પેન્ડિંગ પોલિસી, સૂચનાઓ અને સેટિંગ્સ ખોલો. બંધ કરવા બહાર ટૅપ કરો અથવા મેનુ જમણે સરકાવો.',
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
    title: 'ઝડપથી શોધો',
    description:
      'નીચે નામ, વાહન અથવા મોબાઇલ નંબર લખીને શોધો. રેકોર્ડ પર ટૅપ કરીને સુધારો, લાઇનમાં જ WhatsApp કે SMS મોકલો અથવા થોડી વાર દબાવી રાખીને બધી વિગતોનું ઝડપી પૂર્વાવલોકન જુઓ.',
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
      'કુલ રેકોર્ડ, નજીકની મુદત અને બાકી ફી જુઓ. કેટેગરી પર ટૅપ કરીને રેકોર્ડ ખોલો, રિમાઇન્ડર યાદી જુઓ અથવા વોટ્સએપ વગરના ગ્રાહકોના Calling List માંથી સીધો કોલ કરીને પૂર્ણ (✓) કરો.',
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
    id: 'tour-settings-widget',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'હોમ સ્ક્રીન વિજેટ થીમ અને 8 વિજેટ્સ',
    description:
      'ફક્ત મોબાઇલ સેટિંગ્સમાંથી Android હોમ સ્ક્રીન વિજેટ્સ માટે Frosted Glass, Light અથવા Dark બેકગ્રાઉન્ડ પસંદ કરો. Expiries Ring, Pending Policy, 5-Section Add, સ્ક્રોલેબલ યાદી, Combined 4×2 અને Mark Settled (✓) જેવા 8 સ્વચ્છ વિજેટ્સ હોમ સ્ક્રીન પર મૂકી શકો છો.',
    placement: 'bottom',
  },
  {
    id: 'tour-settings-year',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'વર્ષ અને ફોલ્ડર',
    description:
      'કામનું વર્ષ પસંદ કરો કે ઉમેરો (ડેસ્કટોપમાં લિંક કરેલ ફોલ્ડરનું નામ પણ અહીં દેખાય છે). નીચે Auto-approve renewals ચાલુ-બંધ કરવા તથા વીમા કંપનીઓની યાદી ઉમેરવાના વિકલ્પો ઉપલબ્ધ છે.',
    placement: 'top',
  },
  {
    id: 'tour-settings-data',
    chapter: 'સેટિંગ્સ',
    page: 'settings',
    title: 'બેકઅપ અને રિસ્ટોર',
    description:
      'બંને બ્રાન્ચનો ડેટા બેકઅપ લો અથવા ફાઇલમાંથી રિસ્ટોર કરો. ડેસ્કટોપમાં દરરોજ સાંજે 5:00 વાગ્યે Documents/Shreenath Auto માં 7-દિવસીય ઓટો બેકઅપ લેવાય છે.',
    placement: 'top',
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
