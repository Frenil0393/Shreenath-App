import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.js?url';
import { BranchId, PendingInsuranceRecord } from '../types';

// Configure worker source for browser environment
if (typeof window !== 'undefined') {
  const gwo = (pdfjsLib as any).GlobalWorkerOptions || (pdfjsLib as any).default?.GlobalWorkerOptions;
  if (gwo) {
    gwo.workerSrc = pdfWorkerUrl;
  }
}

export interface ExtractedInsuranceData {
  vehicleNumber: string;
  clientName: string;
  expiryDate: string; // YYYY-MM-DD
  insuranceCompany: string;
  policyNumber?: string;
  phoneNumber?: string;
  vehicleDetails?: string;
}

export const VALID_INDIAN_STATE_CODES = new Set([
  'AN', 'AP', 'AR', 'AS', 'BH', 'BR', 'CH', 'CG', 'DD', 'DN', 'DL', 'GA',
  'GJ', 'HR', 'HP', 'JH', 'JK', 'KA', 'KL', 'LA', 'LD', 'MP', 'MH', 'MN',
  'ML', 'MZ', 'NL', 'OD', 'PB', 'PY', 'RJ', 'SK', 'TN', 'TS', 'TR', 'UP',
  'UK', 'UA', 'WB'
]);

const KNOWN_INSURANCE_COMPANIES: { name: string; patterns: RegExp[] }[] = [
  {
    name: 'Go Digit',
    patterns: [/go\s*digit/i, /digit\s*general\s*insurance/i, /digit\s*insurance/i],
  },
  {
    name: 'Bajaj Allianz',
    patterns: [/bajaj\s*allianz/i, /\bbagic\b/i],
  },
  {
    name: 'ICICI Lombard',
    patterns: [/icici\s*lombard/i, /\bilgic\b/i],
  },
  {
    name: 'Reliance General',
    patterns: [/reliance\s*general/i, /reliance\s*insurance/i, /\brgic\b/i],
  },
  {
    name: 'HDFC ERGO',
    patterns: [/hdfc\s*ergo/i, /hdfc\s*general/i],
  },
  {
    name: 'Tata AIG',
    patterns: [/tata\s*aig/i],
  },
  {
    name: 'SBI General',
    patterns: [
      /sbi\s*general/i,
      /sbi\s*insurance/i,
      /state\s*bank\s*of\s*india\s*(?:general|insurance)/i,
      /\bsbig\b/i,
    ],
  },
  {
    name: 'Royal Sundaram',
    patterns: [/royal\s*sundaram/i, /\brsgic\b/i],
  },
  {
    name: 'The New India Assurance',
    patterns: [/new\s*india\s*assurance/i, /new\s*india\s*insurance/i, /\bniacl\b/i],
  },
  {
    name: 'United India Insurance',
    patterns: [/united\s*india\s*insurance/i, /united\s*india/i, /\buiic(?:l)?\b/i],
  },
  {
    name: 'National Insurance',
    patterns: [/national\s*insurance/i, /national\s*general\s*insurance/i, /\bnicl\b/i],
  },
  {
    name: 'The Oriental Insurance',
    patterns: [/oriental\s*insurance/i, /oriental\s*general\s*insurance/i, /\boicl\b/i],
  },
  {
    name: 'Cholamandalam MS',
    patterns: [/cholamandalam/i, /chola\s*(?:ms|general|insurance)?/i],
  },
  {
    name: 'Shriram General',
    patterns: [
      /sh(?:ri|ree)\s*ram\s*(?:general|insurance|gi\b|gic\b)/i,
      /sriram\s*(?:general|insurance|gi\b|gic\b)/i,
      /sh(?:ri|ree)\s*ram/i,
      /sriram/i,
      /\bsgi\b/i,
    ],
  },
  {
    name: 'Bharti AXA',
    patterns: [/bharti[\s\-_]*axa/i, /bhartiaxa/i],
  },
  {
    name: 'L&T General',
    patterns: [/l\s*&\s*t\s*(?:general|insurance)/i, /lt\s*(?:general\s*)?insurance/i],
  },
  {
    name: 'Kshema General',
    patterns: [/kshema\s*(?:general|insurance)?/i],
  },
  {
    name: 'Future Generali',
    patterns: [/future\s*generali/i, /\bfg\s*(?:general|insurance)/i],
  },
  {
    name: 'Zurich Kotak',
    patterns: [/kotak\s*mahindra\s*(?:general|insurance)/i, /zurich\s*kotak/i, /kotak\s*(?:general|insurance)/i],
  },
  {
    name: 'Magma HDI',
    patterns: [/magma\s*hdi/i],
  },
  {
    name: 'Acko General',
    patterns: [/acko\s*general/i, /acko\s*insurance/i, /\backo\b/i],
  },
  {
    name: 'IFFCO Tokio',
    patterns: [/iffco[\s\-_]*tokio/i, /\bitgi\b/i],
  },
  {
    name: 'Universal Sompo',
    patterns: [/universal\s*sompo/i, /\busgi\b/i],
  },
  {
    name: 'Liberty General',
    patterns: [/liberty\s*general/i, /liberty\s*videocon/i, /liberty\s*insurance/i],
  },
  {
    name: 'Raheja QBE',
    patterns: [/raheja\s*qbe/i],
  },
  {
    name: 'Zuno General',
    patterns: [/zuno\s*general/i, /zuno\s*insurance/i, /edelweiss\s*general/i, /edelweiss\s*insurance/i],
  },
  {
    name: 'Navi General',
    patterns: [/navi\s*general/i, /navi\s*insurance/i],
  },
  {
    name: 'Star Health',
    patterns: [/star\s*health/i],
  },
  {
    name: 'Care Health',
    patterns: [/care\s*health/i, /religare\s*health/i],
  },
  {
    name: 'Niva Bupa',
    patterns: [/niva\s*bupa/i, /max\s*bupa/i],
  },
  {
    name: 'ManipalCigna Health',
    patterns: [/manipal\s*cigna/i, /cigna\s*ttk/i],
  },
  {
    name: 'Aditya Birla Health',
    patterns: [/aditya\s*birla\s*health/i, /aditya\s*birla/i],
  },
];

const CLIENT_LABEL_REGEX =
  /(?:name\s*(?:&|and)?\s*(?:address\s*)?of\s*(?:the\s*)?(?:insured|proposer|policy\s*holder|policyholder|customer|owner)|insured(?:'s)?\s*(?:full\s*)?(?:(?:&|and)\s*address\s*)?name|proposer(?:'s)?\s*name|customer\s*name|policy\s*holder(?:'s)?\s*name|policyholder(?:'s)?\s*name|client\s*name|owner(?:'s)?\s*name)/i;

const NON_CLIENT_NAME_LINE_REGEX =
  /\b(?:agent|broker|intermediary|posp|sp\s*(?:name|code)|nominee|financier|hypothecated|bank\s*name|dealer|surveyor|workshop|branch\s*name|issuing\s*office|corporate\s*office|registered\s*office|servicing\s*office|company\s*name|insurer\s*name|grievance|ombudsman|signatory|verified\s*by)\b/i;

// Word-boundary truncation regexes so substrings like "to" inside "SANTOSH" or "pan" inside "PANKAJ" are never touched.
const TRAILING_NOISE_PATTERNS: RegExp[] = [
  /\binsured\s*(?:add(?:ress)?\.?|name|date|details?|type|status|id|no\.?|contact|mobile|phone|email|copy|sign(?:ature)?)?\b/i,
  /\b(?:present|permanent|communication|correspondence|mailing|billing|registered)?\s*address\b/i,
  /\badd(?:r|ress)?\b\.?(?=\s*[:\-,\/]|\s*$|\s+[A-Za-z])/i,
  /\b(?:proposer|policy\s*holder|policyholder|customer|client\s*name)\b/i,
  /\b(?:date\s+of\s+birth|dob|geographical|registration|regn?\.?\s*no|policy\s*no|engine|chassis|schedule|certificate)\b/i,
  /\b(?:branch|office|gstin|uin|pan\s*(?:no|card|number)?|insurance|company|limited|ltd\.?|pvt\.?|pin\s*code|pincode)\b/i,
  /\b(?:motor|vehicle|liability|premium|total|intermediary|partner|agent|broker|financier|hypothecated)\b/i,
  /\b(?:tele(?:phone)?|tel\.?|mobile|mob\.?|phone|contact|e-?mail|valid\s*(?:from|till|upto)|period|from|to)\b/i,
  /\b(?:business|profession|occupation|signature|authority)\b/i,
  /\b(?:s\/o|w\/o|d\/o|c\/o|h\.?no\.?|plot\s*no|flat\s*no|sector|block|floor|village|taluka|tal\.?|dist\.?|district|pincode|state)\b/i,
  /\b(?:at\s*(?:&|and)?\s*post|at\.?\/?po\.?|opp\.?|near|behind)\b/i,
];

function cleanNameCandidate(raw: string): string {
  if (!raw) return '';
  let str = raw.replace(/\s+/g, ' ').trim();

  // Strip leading header labels repeatedly in case two headers stack ("Name of Insured : Insured Name:")
  const leadingLabel =
    /^(?:name\s*(?:&|and)?\s*(?:address\s*)?of\s*(?:the\s*)?(?:insured|proposer|policy\s*holder|policyholder|customer|owner)|insured(?:'s)?\s*(?:full\s*)?(?:(?:&|and)\s*address\s*)?name|proposer(?:'s)?\s*name|customer\s*name|policy\s*holder(?:'s)?\s*name|policyholder(?:'s)?\s*name|client\s*name|owner(?:'s)?\s*name|insured(?:\s*name)?|proposer|name)(?:\s*[\/&]\s*(?:proposer|insured|address|add\.?|contact))?[:\-\s]*/i;
  for (let pass = 0; pass < 2; pass++) {
    const next = str.replace(leadingLabel, '').trim();
    if (next === str) break;
    str = next;
  }

  // Strip numeric tokens (house no, pin, phone, dates) and address commas
  const digitIdx = str.search(/\s+\d|^\d|,/);
  if (digitIdx !== -1) {
    str = str.substring(0, digitIdx).trim();
  }

  // Strip honorific prefixes properly even when followed by a period (with or without space, e.g. "MR. RAMESH" or "MR.RAMESH")
  str = str
    .replace(/(?:^|\s)(?:mr|mrs|ms|miss|shri|shree|smt|kumari|kum|m\/s|dr|prof)(?:\.(?=\s|[A-Za-z]|$)|(?=\s|$))/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  // Truncate at earliest whole-word label / address / metadata noise boundary
  let earliestIdx = str.length;
  for (const pat of TRAILING_NOISE_PATTERNS) {
    const match = pat.exec(str);
    if (match && match.index < earliestIdx) {
      earliestIdx = match.index;
    }
  }
  if (earliestIdx < str.length) {
    str = str.substring(0, earliestIdx).trim();
  }

  // Strip any remaining standalone trailing "ADD" / "INSURED" / honorific left by truncation
  str = str
    .replace(/^[:\-\s/.,&]+/, '')
    .replace(/[:\-\s/.,&]+$/, '')
    .replace(/\s+(?:insured|add|addr|proposer|owner|mr|mrs|ms|shri|smt)\.?$/i, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (str.length < 3 || /^[0-9\s.,-]+$/.test(str)) return '';
  if (
    /^(?:insured|insured\s*add(?:ress)?|add|addr|address|proposer|owner|name|date|geographical|registration|authority|schedule|certificate|unknown|client|customer|policy\s*holder|policyholder|none|nil|n\/a|na|salaried|business|individual|female|male)$/i.test(
      str,
    )
  ) {
    return '';
  }
  return str;
}

const PDF_OPEN_TIMEOUT_MS = 15000;

/**
 * Extracts plain text and visually reconstructed lines from up to the first 3 pages
 * of a PDF ArrayBuffer, releasing all PDF.js document/page worker resources cleanly.
 */
export async function extractTextAndLinesFromPDF(buffer: ArrayBuffer): Promise<{ fullText: string; lines: string[] }> {
  const getDoc = (pdfjsLib as any).getDocument || (pdfjsLib as any).default?.getDocument || (pdfjsLib as any).default;
  if (typeof getDoc !== 'function') {
    throw new Error('pdfjsLib getDocument function could not be resolved');
  }

  const loadingTask = getDoc({
    data: buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer),
    disableFontFace: true,
    disableAutoFetch: true,
    disableStream: true,
    isEvalSupported: false,
    useSystemFonts: false,
    verbosity: 0,
  });

  let pdfDoc: any = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    pdfDoc = await Promise.race([
      loadingTask.promise,
      new Promise<never>((_resolve, reject) => {
        timeoutId = setTimeout(() => {
          try {
            void loadingTask?.destroy?.();
          } catch {
            // ignore cleanup failure on timeout
          }
          reject(new Error('PDF load timed out'));
        }, PDF_OPEN_TIMEOUT_MS);
      }),
    ]);

    const numPages = Math.min(Number(pdfDoc?.numPages) || 0, 3);
    const allLines: string[] = [];

    for (let i = 1; i <= numPages; i++) {
      let page: any = null;
      try {
        page = await pdfDoc.getPage(i);
        const textContent = await page.getTextContent();
        const items = (textContent.items as any[]).filter((it) => it.str && it.str.trim());

        // Sort items by Y descending (top to bottom), then X ascending (left to right)
        items.sort((a, b) => {
          const yA = a.transform[5];
          const yB = b.transform[5];
          if (Math.abs(yA - yB) > 3) return yB - yA;
          return a.transform[4] - b.transform[4];
        });

        let currentY: number | null = null;
        let currentLine: string[] = [];

        for (const it of items) {
          const y = it.transform[5];
          if (currentY === null || Math.abs(currentY - y) > 3) {
            if (currentLine.length) {
              allLines.push(currentLine.join(' '));
            }
            currentLine = [it.str.trim()];
            currentY = y;
          } else {
            currentLine.push(it.str.trim());
          }
        }
        if (currentLine.length) {
          allLines.push(currentLine.join(' '));
        }
      } finally {
        try {
          page?.cleanup?.();
        } catch {
          // ignore page cleanup error
        }
        page = null;
      }
    }

    return {
      fullText: allLines.join('\n'),
      lines: allLines,
    };
  } finally {
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    try {
      await pdfDoc?.cleanup?.();
    } catch {
      // ignore doc cleanup error
    }
    try {
      await pdfDoc?.destroy?.();
    } catch {
      // ignore doc destroy error
    }
    try {
      await loadingTask?.destroy?.();
    } catch {
      // ignore task destroy error
    }
    pdfDoc = null;
  }
}

/**
 * Parses Indian vehicle number strictly from raw text or file name.
 * Validates state codes against VALID_INDIAN_STATE_CODES (rejects currency prefixes like RS6000).
 */
export function extractVehicleNumber(text: string, fileName?: string): string | null {
  // 1. Look for explicit registration / vehicle number label prefix
  const labelRegex = /(?:reg(?:istration|n)?\.?\s*(?:no|number|mark)?\.?|veh(?:icle)?\.?\s*(?:reg(?:istration|n)?\.?\s*)?(?:no|number)?\.?)\s*[:\-\/]?\s*([A-Z]{2}\s*[-.\s]?\s*[0-9]{1,2}\s*[-.\s]?\s*[A-Z]{0,3}\s*[-.\s]?\s*[0-9]{3,4}|[0-9]{2}\s*[-.\s]?BH\s*[-.\s]?[0-9]{4}\s*[-.\s]?[A-Z]{1,2})\b/gi;
  let match: RegExpExecArray | null;
  while ((match = labelRegex.exec(text)) !== null) {
    const raw = match[1].replace(/[\s.-]/g, '').toUpperCase();
    if (/^[0-9]{2}BH/i.test(raw) && raw.length >= 8 && raw.length <= 11) {
      return raw;
    }
    const state = raw.slice(0, 2);
    if (VALID_INDIAN_STATE_CODES.has(state) && raw.length >= 7 && raw.length <= 11) {
      return raw;
    }
  }

  // 2. Bharat (BH) series format: e.g. 22 BH 1234 AB
  const bhRegex = /\b([0-9]{2})\s*[-.\s]?(BH)\s*[-.\s]?([0-9]{4})\s*[-.\s]?([A-Z]{1,2})\b/gi;
  while ((match = bhRegex.exec(text)) !== null) {
    return (match[1] + match[2] + match[3] + match[4]).toUpperCase().replace(/[\s.-]/g, '');
  }

  // 3. Standard Indian registration with spaces / hyphens: e.g. GJ - 03 - CA - 9497, GJ03AT0010
  const stdRegex = /\b([A-Z]{2})\s*[-.\s]?\s*([0-9]{1,2})\s*[-.\s]?\s*([A-Z]{1,3})\s*[-.\s]?\s*([0-9]{4})\b/gi;
  while ((match = stdRegex.exec(text)) !== null) {
    const state = match[1].toUpperCase();
    if (VALID_INDIAN_STATE_CODES.has(state)) {
      return (state + match[2].padStart(2, '0') + match[3] + match[4]).toUpperCase().replace(/[\s.-]/g, '');
    }
  }

  // 4. Short format: e.g. GJ3A1234, GJ-3-1234
  const shortRegex = /\b([A-Z]{2})\s*[-.\s]?\s*([0-9]{1,2})\s*[-.\s]?\s*([A-Z]{0,2})\s*[-.\s]?\s*([0-9]{3,4})\b/gi;
  while ((match = shortRegex.exec(text)) !== null) {
    const state = match[1].toUpperCase();
    if (VALID_INDIAN_STATE_CODES.has(state)) {
      const raw = (state + match[2] + match[3] + match[4]).toUpperCase().replace(/[\s.-]/g, '');
      if (raw.length >= 6) return raw;
    }
  }

  // 5. Try extracting from file name if available
  if (fileName) {
    const fnMatch = fileName.match(/([A-Z]{2})\s*[-.\s]?\s*([0-9]{1,2})\s*[-.\s]?\s*([A-Z]{0,3})\s*[-.\s]?\s*([0-9]{3,4})/i);
    if (fnMatch) {
      const state = fnMatch[1].toUpperCase();
      if (VALID_INDIAN_STATE_CODES.has(state)) {
        return fnMatch[0].replace(/[\s.-]/g, '').toUpperCase();
      }
    }
  }

  return null;
}

/**
 * Extracts Client / Insured Name with line-aware pattern recognition and keyword sanitation.
 */
export function extractClientName(lines: string[], _text?: string, fileName?: string): string {
  const scoredCandidates: { name: string; score: number }[] = [];

  const pushCandidate = (raw: string, baseScore: number) => {
    const cleaned = cleanNameCandidate(raw);
    if (!cleaned || NON_CLIENT_NAME_LINE_REGEX.test(cleaned)) return;
    const words = cleaned.split(/\s+/).filter((w) => /[A-Za-z]/.test(w));
    if (words.length === 0) return;
    let score = baseScore;
    if (words.length >= 2 && words.length <= 5) score += 20;
    else if (words.length === 1 && cleaned.length >= 5) score += 5;
    score += Math.min(cleaned.length, 40) * 0.25;
    scoredCandidates.push({ name: cleaned, score });
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const hasExplicitClientLabel = CLIENT_LABEL_REGEX.test(l);
    if (!hasExplicitClientLabel && NON_CLIENT_NAME_LINE_REGEX.test(l)) continue;

    // 1. Go Digit / tabular pattern: 'Name ABLA PAL Vehicle Registration No.' or 'Name TEJABHAI ...' at EOL
    const digitMatch = l.match(
      /(?:^|\b)Name\s*[:\-]?\s+([A-Za-z.\s'\-]{3,90}?)(?=\s+(?:Vehicle|Partner|Address|Insured|Add\.?|Proposer|S\/O|D\/O|W\/O|C\/O|Mobile|Phone|Email|Policy|GSTIN|PAN)\b|$)/i,
    );
    if (digitMatch && digitMatch[1] && !/\b(?:agent|broker|partner|nominee|company|bank|financier|intermediary)\s+name\b/i.test(l)) {
      pushCandidate(digitMatch[1], 80);
    }

    // 2. Standard explicit Insured / Proposer / Policyholder Name on the same line
    const insMatch = l.match(
      /(?:name\s*(?:&|and)?\s*(?:address\s*)?of\s*(?:the\s*)?(?:insured|proposer|policy\s*holder|policyholder|customer|owner)|insured(?:'s)?\s*(?:full\s*)?(?:(?:&|and)\s*address\s*)?name|proposer(?:'s)?\s*name|customer\s*name|policy\s*holder(?:'s)?\s*name|policyholder(?:'s)?\s*name|client\s*name|owner(?:'s)?\s*name)(?:\s*[\/&]\s*(?:proposer|insured|address|add\.?|contact))?\s*[:\-]?\s*([A-Za-z0-9\s.,\/'\-&]{3,100})/i,
    );
    if (insMatch && insMatch[1]) {
      pushCandidate(insMatch[1], 100);
    }

    // 3. Multi-line label: label on line i, value on line i+1 (or i+2 if line i+1 is blank/sub-label)
    if (
      /(?:name\s*(?:&|and)?\s*(?:address\s*)?of\s*(?:the\s*)?(?:insured|proposer|policy\s*holder|policyholder|customer|owner)|insured(?:'s)?\s*(?:full\s*)?(?:(?:&|and)\s*address\s*)?name|proposer(?:'s)?\s*name|customer\s*name|policy\s*holder(?:'s)?\s*name|policyholder(?:'s)?\s*name|client\s*name|owner(?:'s)?\s*name)(?:\s*[\/&]\s*(?:proposer|insured|address|add\.?|contact))?\s*[:\-]?$/i.test(
        l.trim(),
      ) ||
      /^\s*Insured(?:'s)?\s*Details?\s*[:\-]?$/i.test(l)
    ) {
      for (let offset = 1; offset <= 2 && i + offset < lines.length; offset++) {
        const nextLine = lines[i + offset];
        if (!NON_CLIENT_NAME_LINE_REGEX.test(nextLine)) {
          pushCandidate(nextLine, 95 - offset * 5);
        }
      }
    }

    // 4. Honorific-prefixed line (e.g. 'MR. SOJITRA Jasminbhai MOHANBHAI INSURED')
    const mrMatch = l.match(/^(?:mr|mrs|ms|miss|shri|shree|smt|m\/s|dr)(?:\.\s*|\s+)([A-Za-z0-9\s.,'\-&]{3,90})/i);
    if (mrMatch && mrMatch[1]) {
      const withoutDate = mrMatch[1].replace(/\b(?:0[1-9]|[12][0-9]|3[01])\/(?:0[1-9]|1[012])\/(?:19|20)\d\d\b.*/, '').trim();
      pushCandidate(withoutDate, 70);
    }
  }

  // Fallback: check filename if it has client name after hyphen (e.g. 'GJ03DD-6742 - TEJABHAI NANJIBHAI PIPALVA.pdf')
  if (fileName) {
    const fnClean = fileName.replace(/\.pdf$/i, '').trim();
    const parts = fnClean.split(/\s*-\s*/);
    if (parts.length >= 2) {
      const candidate = parts[parts.length - 1].trim();
      if (!/^(?:e|e2|final|final2|unlocked|updated|policy|copy|document)$/i.test(candidate)) {
        pushCandidate(candidate, 60);
      }
    }
  }

  if (scoredCandidates.length > 0) {
    scoredCandidates.sort((a, b) => b.score - a.score);
    return scoredCandidates[0].name;
  }

  return 'Unknown Client';
}

const KNOWN_VEHICLE_MAKES_SOURCE = [
  'MARUTI SUZUKI',
  'MARUTI',
  'HYUNDAI',
  'TATA MOTORS',
  'TATA',
  'MAHINDRA & MAHINDRA',
  'MAHINDRA',
  'HONDA MOTORCYCLE',
  'HONDA',
  'HERO MOTOCORP',
  'HERO HONDA',
  'HERO',
  'BAJAJ AUTO',
  'BAJAJ',
  'TVS MOTOR',
  'TVS',
  'ROYAL ENFIELD',
  'YAMAHA',
  'SUZUKI MOTORCYCLE',
  'SUZUKI',
  'KIA',
  'TOYOTA KIRLOSKAR',
  'TOYOTA',
  'VOLKSWAGEN',
  'VW',
  'SKODA',
  'RENAULT',
  'NISSAN',
  'MG MOTOR',
  'MORRIS GARAGES',
  'MG',
  'JEEP',
  'CITROEN',
  'FORCE MOTORS',
  'FORCE',
  'ASHOK LEYLAND',
  'EICHER MOTORS',
  'EICHER',
  'BHARATBENZ',
  'BHARAT BENZ',
  'PIAGGIO',
  'ATUL AUTO',
  'ATUL',
  'TAFE TRACTORS',
  'TAFE',
  'MASSEY FERGUSON',
  'SWARAJ',
  'SONALIKA',
  'ESCORTS',
  'FARMTRAC',
  'POWERTRAC',
  'JOHN DEERE',
  'NEW HOLLAND',
  'KUBOTA',
  'VST SHAKTI',
  'CAPTAIN',
  'PREET',
  'SML ISUZU',
  'ISUZU',
  'BMW',
  'MERCEDES',
  'AUDI',
  'VOLVO',
  'OLA ELECTRIC',
  'OLA',
  'ATHER',
  'CHETAK',
  'JAWA',
  'YEZDI',
  'TRIUMPH',
  'KTM',
  'VESPA',
  'APRILIA',
];

const VEHICLE_MAKE_REGEX = new RegExp(
  `\\b(${KNOWN_VEHICLE_MAKES_SOURCE.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|')})(?!\\s*(?:aig|allianz|general|insurance|assurance|ergo|lombard|finance|finserv|capital|bank))\\b`,
  'i',
);

const KNOWN_VEHICLE_MODELS_LIST = [
  // Two-wheelers
  'SPLENDOR\\s*(?:PLUS|\\+|PRO|NXG|ISMART)?',
  'SUPER\\s*SPLENDOR',
  'HF\\s*DELUXE',
  'HF\\s*100',
  'PASSION\\s*(?:PRO|PLUS|XPRO)?',
  'GLAMOUR',
  'CD\\s*(?:DELUXE|110|100)',
  'PLEASURE\\s*(?:PLUS|\\+)?',
  'DESTINI\\s*125',
  'MAESTRO\\s*EDGE',
  'XPULSE',
  'XTREME',
  'KARIZMA',
  'ACTIVA\\s*(?:125|6G|5G|4G|3G|I)?',
  'SHINE\\s*(?:100|125|SP)?',
  'SP\\s*125',
  'SP125',
  'UNICORN',
  'GRAZIA',
  'DIO',
  'HORNET',
  'LIVO',
  'CBR',
  'CB\\s*350',
  'PULSAR\\s*(?:NS\\s*\\d+|RS\\s*\\d+|N\\s*\\d+|F\\s*\\d+|125|150|180|200|220)?',
  'PLATINA',
  'CT\\s*(?:100|110|125)',
  'DISCOVER',
  'DOMINAR',
  'AVENGER',
  'BOXER',
  'CHETAK',
  'APACHE\\s*(?:RTR\\s*\\d*)?',
  'JUPITER\\s*(?:125|ZX)?',
  'NTORQ',
  'RAIDER',
  'RONIN',
  'STAR\\s*CITY',
  'RADEON',
  'SPORT',
  'XL\\s*100',
  'XL100',
  'ACCESS\\s*125',
  'BURGMAN',
  'AVENIS',
  'GIXXER',
  'FZ[SX]?(?:\\s*FI)?',
  'R15',
  'MT\\s*15',
  'FASCINO',
  'RAY\\s*ZR',
  'CLASSIC\\s*(?:350|500)?',
  'BULLET\\s*(?:350|500)?',
  'METEOR\\s*350',
  'HUNTER\\s*350',
  'HIMALAYAN',
  'S1\\s*(?:PRO|AIR|X)',
  // Cars & SUVs
  'SWIFT\\s*(?:DZIRE|VXI|LXI|ZXI|VDI|LDI|ZDI)?',
  'DZIRE',
  'BALENO',
  'ALTO\\s*(?:K10|800|LXI)?',
  'WAGON\\s*R',
  'WAGONR',
  'BREZZA',
  'VITARA\\s*BREZZA',
  'GRAND\\s*VITARA',
  'FRONX',
  'ERTIGA',
  'XL6',
  'EECO',
  'CELERIO',
  'IGNIS',
  'CIAZ',
  'S[\\s\\-]?PRESSO',
  'JIMNY',
  'OMNI',
  'CRETA',
  'VENUE',
  'EXTER',
  'AURA',
  'GRAND\\s*I10(?:\\s*NIOS)?',
  'I20(?:\\s*ACTIVE|N\\s*LINE)?',
  'I10',
  'SANTRO\\s*(?:XING)?',
  'EON',
  'XCENT',
  'VERNA',
  'ALCAZAR',
  'ACCENT',
  'TUCSON',
  'NEXON',
  'PUNCH',
  'TIAGO',
  'TIGOR',
  'ALTROZ',
  'HARRIER',
  'SAFARI',
  'CURVV',
  'INDICA',
  'INDIGO',
  'SUMO',
  'SCORPIO(?:\\s*N|\\s*CLASSIC)?',
  'BOLERO(?:\\s*NEO|\\s*PIK[\\s-]?UP|\\s*CAMPER)?',
  'THAR(?:\\s*ROXX)?',
  'XUV\\s*(?:3XO|300|400|500|700)',
  'TUV\\s*300',
  'KUV\\s*100',
  'MARAZZO',
  'XYLO',
  'CITY',
  'AMAZE',
  'ELEVATE',
  'CIVIC',
  'WR[\\s-]?V',
  'JAZZ',
  'BRIO',
  'INNOVA\\s*(?:CRYSTA|HYCROSS)?',
  'FORTUNER',
  'GLANZA',
  'URBAN\\s*CRUISER\\s*(?:HYRYDER|TAISOR)?',
  'HYRYDER',
  'ETIOS(?:\\s*LIVA)?',
  'HILUX',
  'SONET',
  'SELTOS',
  'CARENS',
  'KWID',
  'TRIBER',
  'KIGER',
  'DUSTER',
  'MAGNITE',
  'POLO',
  'VENTO',
  'VIRTUS',
  'TAIGUN',
  'SLAVIA',
  'KUSHAQ',
  'RAPID',
  'HECTOR',
  'ASTOR',
  'COMET',
  'WINDSOR',
  'COMPASS',
  // Commercial / Auto / Tractors
  'LPT\\s*\\d+[A-Za-z0-9\\s]*',
  'ACE(?:\\s*GOLD|\\s*MEGA)?',
  'INTRA\\s*V\\d+',
  'YODHA',
  'MAGIC',
  'JEETO',
  'SUPRO',
  'DOST(?:\\s*PLUS|\\s*STRONG)?',
  'BADA\\s*DOST',
  'RE\\s*COMPACT',
  'MAXIMA',
  'APE\\s*[A-Za-z0-9]*',
  'MF\\s*(?:245|1035|241|7250)[A-Za-z0-9\\-\\s]*',
  '(?:575|475|415|265|275)\\s*DI',
  '(?:735|744|855|742)\\s*(?:FE|XT|XM)',
  'ARJUN\\s*NOVO',
  'YUVO',
];

const KNOWN_VEHICLE_MODELS_REGEX = new RegExp(`\\b(?:${KNOWN_VEHICLE_MODELS_LIST.join('|')})\\b`, 'i');

const VEHICLE_PLACEHOLDER_REGEX =
  /^(?:make|model|variant|sub[\s\-]*type|subtype|vehicle|vehicle\s*(?:details?|model|name|type|class|make)|details?|description|model\s*description|make\s*[\/&]\s*model|model\s*[\/&]\s*variant|type|class|na|n\/a|nil|none|unknown|private\s*car|two\s*wheeler|2\s*wheeler|motor\s*cycle|motorcycle|scooter|commercial\s*vehicle|goods\s*carrying|passenger\s*carrying|misc(?:ellaneous)?\s*vehicle|petrol|diesel|cng|lpg|electric|battery|bifuel|bi[\s\-]?fuel|hybrid|bs[\s\-]*vi|bs[\s\-]*iv|std|standard)$/i;

function cleanVehicleCandidate(raw: string): string {
  if (!raw) return '';
  let val = raw.replace(/\s+/g, ' ').trim();

  // Iteratively peel leading column/field labels ("Variant :", "Make / Model :", "Make of the Vehicle", "Sub-Type:")
  const leadingLabel =
    /^[\s:|\/\-•]*(?:make\s*(?:&|\/|and)?\s*model(?:\s*\/\s*variant)?(?:\s*of\s+(?:the\s+)?vehicle)?|model\s*(?:&|\/|and)?\s*(?:vehicle\s*)?variant|model\s*description|model\s*name|make\s*of\s+(?:the\s+)?vehicle|of\s+(?:the\s+)?vehicle|vehicle\s*(?:make|model|variant|details?|name|description)|sub[\s\-]*(?:type|variant)|variant(?:\s*\([^\)]*\))?|manufacturer|description|make|model)[\s:|\/\-]*/i;
  for (let pass = 0; pass < 3; pass++) {
    const next = val.replace(leadingLabel, '').trim();
    if (next === val) break;
    val = next;
  }

  // Strip parenthetical header fragments like "(Sub-Type)" left at the start
  val = val.replace(/^\([^\)]*(?:type|variant|model)[^\)]*\)\s*/i, '').trim();

  // Truncate before technical columns or policy details
  val = val
    .replace(
      /\s+(?:body\s*type|type\s*of\s*body|vehicle\s*(?:type|class|category|idv|age|color|colour)|fuel(?:\s*type)?|petrol|diesel|cng|lpg|electric|battery|bi[\s\-]?fuel|bifuel|hybrid|\(p\)|\(d\)|cubic\s*capacity|\bcc\b|seating(?:\s*capacity)?|\bgvw\b|gross\s*veh|chassis|engine|rto\b|zone\b|yr\s*of|year\s*of|mfg\.?\s*yr|mfg\s*year|\byom\b|reg(?:istration)?\.?\s*(?:no|num|date)|policy\s*no|\bidv\b|bs[\s\-]?(?:iii|iv|vi|3|4|6)\b|no\.?\s*of\s*wheels?|carrying\s*capacity|hypothecation|financier)\b.*/i,
      '',
    )
    .trim();

  // Strip trailing numeric CC + seating columns (e.g. "SANTRO XING GLS 1086 5" -> "SANTRO XING GLS")
  val = val.replace(/\s+\d{3,4}\s+\d{1,2}$/, '').trim();
  // Strip standalone trailing 4-digit manufacturing year or 3-4 digit CC with "CC"
  val = val.replace(/\s+\d{2,4}\s*cc$/i, '').trim();
  val = val.replace(/\s+(?:19[89]\d|20[0-3]\d)$/, '').trim();

  // Replace field delimiter slashes ("HERO / SPLENDOR+") with spaces while keeping model codes ("MF 245 DI-J")
  val = val.replace(/\s*\/\s*/g, ' ').replace(/^[\/\-:,.\s]+|[\/\-:,.\s]+$/g, '');
  val = val.replace(/\s+/g, ' ').trim();

  // Collapse repeated adjacent brand tokens ("TATA TATA NEXON" -> "TATA NEXON", "MARUTI MARUTI SUZUKI" -> "MARUTI SUZUKI")
  const tokens = val.split(' ');
  const deduped: string[] = [];
  for (const tok of tokens) {
    if (deduped.length === 0 || deduped[deduped.length - 1].toLowerCase() !== tok.toLowerCase()) {
      deduped.push(tok);
    }
  }
  val = deduped.join(' ').trim();

  if (val.length < 3 || /^[0-9\s.\-\/]+$/.test(val) || VEHICLE_PLACEHOLDER_REGEX.test(val)) {
    return '';
  }
  return val;
}

function scoreVehicleCandidate(val: string, baseScore: number): number {
  const words = val.split(/\s+/).filter(Boolean);
  let score = baseScore;
  const hasMake = VEHICLE_MAKE_REGEX.test(val);
  const hasModel = KNOWN_VEHICLE_MODELS_REGEX.test(val);
  if (hasMake && words.length >= 2) score += 35;
  if (hasModel) score += 25;
  // Penalize bare brand names ("HYUNDAI") so any full Make+Model candidate wins cleanly
  if (hasMake && words.length === 1 && !hasModel) score -= 45;
  return score;
}

/**
 * Extracts vehicle make & model across Indian insurers (Go Digit, Bajaj, Zuno, HDFC, ICICI, Tata, Royal Sundaram, etc.)
 */
export function extractVehicleDetails(lines: string[], text: string): string {
  const candidates: { value: string; score: number }[] = [];

  const pushVehicle = (raw: string, baseScore: number) => {
    const cleaned = cleanVehicleCandidate(raw);
    if (!cleaned) return;
    candidates.push({ value: cleaned, score: scoreVehicleCandidate(cleaned, baseScore) });
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];

    // Special case preserved for Digit/commercial tractor policies
    const tafeMatch = l.match(/(TAFE\s*TRACTORS\s*[A-Z0-9\-\s]{2,20})/i);
    if (tafeMatch && tafeMatch[1]) {
      pushVehicle(tafeMatch[1], 95);
    }

    // 1. Bajaj Allianz / PSU / Reliance schedule row across any Indian state:
    //    e.g. 'GJ - 03 - CA - 9497 JANUARY/2008 HYUNDAI SANTRO XING GLS 1086 0 PETROL(P)'
    //    or   'RJ14AB1234 2021 MARUTI SWIFT VXI 1197 5 PETROL'
    const rowWithReg = l.match(
      /(?:[A-Z]{2}\s*[-.\s]*[0-9]{1,2}\s*[-.\s]*[A-Z]{0,3}\s*[-.\s]*[0-9]{3,4}|[0-9]{2}\s*[-.\s]?BH\s*[-.\s]?[0-9]{4}\s*[-.\s]?[A-Z]{1,2})\s+(?:(?:[A-Z]+\/)?(?:19|20)\d{2}\s+)?([A-Z][A-Za-z0-9\s\/\+\-&]{3,55}?)(?:\s+\d{2,5}\s+\d{1,2}\s+(?:PETROL|DIESEL|CNG|LPG|ELECTRIC|BATTERY|BIFUEL|BI-FUEL|HYBRID)|\s+(?:PETROL|DIESEL|CNG|LPG|ELECTRIC|BATTERY)(?:\([PD]\))?)/i,
    );
    if (rowWithReg && rowWithReg[1]) {
      pushVehicle(rowWithReg[1], 92);
    }

    // Also match schedule spec row without reg no on same line (wrapped Bajaj/PSU tables)
    if (VEHICLE_MAKE_REGEX.test(l)) {
      const rowNoReg = l.match(
        new RegExp(
          `(${KNOWN_VEHICLE_MAKES_SOURCE.map((m) => m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')).join('|')})(?!\\s*(?:aig|allianz|general|insurance))\\s+([A-Za-z0-9\\s\\/\\+\\-&]{2,45}?)(?:\\s+\\d{2,5}\\s+\\d{1,2}\\s+(?:PETROL|DIESEL|CNG|LPG|ELECTRIC|BATTERY|BIFUEL|HYBRID)|\\s+(?:PETROL|DIESEL|CNG|LPG|ELECTRIC|BATTERY)(?:\\([PD]\\))?)`,
          'i',
        ),
      );
      if (rowNoReg) {
        pushVehicle(`${rowNoReg[1]} ${rowNoReg[2]}`, 90);
      }
    }

    // 2. Combined Make & Model / Model Description labels (same line or wrapped onto i+1)
    const combinedRegex =
      /(?:make\s*(?:&|\/|and|\-)\s*model(?:\s*\/\s*variant)?(?:\s*description)?|manufacturer\s*(?:&|\/|and)\s*model|vehicle\s*(?:make\s*(?:&|\/|and)?\s*model|model|description)|model\s*\/\s*(?:vehicle\s*)?variant(?:\s*\([^\)]*\))?|model\s*description|model\s*name)\s*[:\-]?\s*(.*)$/i;
    const combinedMatch = l.match(combinedRegex);
    if (combinedMatch) {
      const sameLineVal = (combinedMatch[1] || '').trim();
      if (sameLineVal && !VEHICLE_PLACEHOLDER_REGEX.test(sameLineVal)) {
        pushVehicle(sameLineVal, 88);
      } else if (i + 1 < lines.length) {
        // Check if previous line had Make or if next line contains Make + Model
        pushVehicle(lines[i + 1], 84);
      }
    }

    // 3. Column header row ("Make Model Variant Fuel CC") followed by value row on i+1
    if (
      /\bmake\b/i.test(l) &&
      /\bmodel\b/i.test(l) &&
      !VEHICLE_MAKE_REGEX.test(l) &&
      i + 1 < lines.length
    ) {
      pushVehicle(lines[i + 1], 85);
    }

    // 4. Separate Make and Model on the same line: e.g. 'Make HYUNDAI Model/Vehicle Variant (Sub-Type) SANTRO XING/ERLX XO'
    //    or Royal Sundaram: 'Make of the Vehicle MARUTI SUZUKI Model Description SWIFT DZIRE VXI O BSIV'
    const sameLineSeparate = l.match(
      /\b(?:make\s*(?:of\s*(?:the\s*)?vehicle|name)|manufacturer\s*(?:name)?|make)\s*[:\-]?\s+([A-Za-z0-9&.\s]{2,28}?)\s+(?:model(?:\s*[\/&]\s*vehicle|\s*[\/&])?\s*(?:variant|description|name)(?:\s*\([^\)]*\))?|model(?:\s*\/\s*vehicle)?(?:\s*\([^\)]*\))?|sub[\s\-]*(?:type|variant)(?:\s*\([^\)]*\))?|variant(?:\s*\([^\)]*\))?)\s*[:\-]?\s+([A-Za-z0-9\s.\-\/+]{2,45})/i,
    );
    if (sameLineSeparate && sameLineSeparate[1] && sameLineSeparate[2]) {
      pushVehicle(`${sameLineSeparate[1]} ${sameLineSeparate[2]}`, 96);
    }

    // 5. Make on line i -> Model/Variant on lines i+1 .. i+4 (Go Digit, HDFC, ICICI, Zuno, Tata)
    const makeOnlyMatch = l.match(
      /\b(?:make\s*(?:of\s*(?:the\s*)?vehicle|name)|manufacturer\s*(?:name)?|make)\s*[:\-]?\s+([A-Za-z][A-Za-z0-9&\s.\-]{1,30})/i,
    );
    if (makeOnlyMatch && makeOnlyMatch[1]) {
      let makePart = makeOnlyMatch[1]
        .replace(/\b(?:model|variant|fuel|cc|year|chassis|engine|body|seating|type|reg(?:istration)?)\b.*/i, '')
        .trim();
      // Reject insurer text accidentally near "Make"
      if (makePart && !/\b(?:allianz|aig|general|insurance|lombard|ergo)\b/i.test(makePart)) {
        let foundModel = '';
        if (/\b(?:model|variant|sub[\s\-]*type)[^A-Za-z0-9]*$/i.test(l) && i + 1 < lines.length) {
          const wrappedCandidate = cleanVehicleCandidate(lines[i + 1]);
          if (wrappedCandidate) foundModel = wrappedCandidate;
        }
        for (let j = i + 1; !foundModel && j <= Math.min(i + 4, lines.length - 1); j++) {
          const nextL = lines[j];
          const explicitModel = nextL.match(
            /\b(?:model(?:\s*[\/&]\s*vehicle|\s*[\/&])?\s*(?:variant|description|name)(?:\s*\([^\)]*\))?|model(?:\s*\/\s*vehicle)(?:\s*\([^\)]*\))?|model(?:\s*\([^\)]*\))?|sub[\s\-]*(?:type|variant)(?:\s*\([^\)]*\))?|variant(?:\s*\([^\)]*\))?)\s*(?:[:\-]|\s)\s*(.+)$/i,
          );
          if (explicitModel && explicitModel[1]) {
            const candidate = cleanVehicleCandidate(explicitModel[1]);
            if (candidate) {
              foundModel = candidate;
              break;
            }
          }
          // Label-only on line j, value on j+1
          if (
            /^\s*(?:model(?:\s*[\/&]\s*vehicle|\s*[\/&])?\s*(?:variant|description|name)?|sub[\s\-]*(?:type|variant)|variant)(?:\s*\([^\)]*\))?\s*[:\-]?$/i.test(
              nextL,
            ) &&
            j + 1 < lines.length
          ) {
            const candidate = cleanVehicleCandidate(lines[j + 1]);
            if (candidate) {
              foundModel = candidate;
              break;
            }
          }
          // Known model token near Make line
          const knownModel = nextL.match(KNOWN_VEHICLE_MODELS_REGEX);
          if (knownModel && knownModel[0]) {
            foundModel = knownModel[0];
            break;
          }
        }
        if (foundModel) {
          pushVehicle(`${makePart} ${foundModel}`, 92);
        } else {
          // Weak single-brand fallback only if nothing fuller is found anywhere else in the PDF
          pushVehicle(makePart, 40);
        }
      }
    }

    // 6. Model Description / Tata Commercial fallback ("Registration Number GJ14T4396 Model Description LPT 909 Ex2 CAB")
    const modelDesc = l.match(/Model\s*Description\s*[:\-]?\s*([A-Za-z0-9\s\/\-]+?)(?:\s+Gross|\s+Type|\s+Seating|$)/i);
    if (modelDesc && modelDesc[1]) {
      const cleanedDesc = cleanVehicleCandidate(modelDesc[1]);
      if (cleanedDesc) {
        const prefixed = VEHICLE_MAKE_REGEX.test(cleanedDesc) ? cleanedDesc : `Tata ${cleanedDesc}`;
        pushVehicle(prefixed, 82);
      }
    }

    // 7. Brand + model directly visible on same line (not an insurance company line)
    if (!/\b(?:insurance|allianz|aig|lombard|ergo|general|assurance|bank|financier|ombudsman)\b/i.test(l)) {
      const makeMatch = l.match(VEHICLE_MAKE_REGEX);
      const modelMatch = l.match(KNOWN_VEHICLE_MODELS_REGEX);
      if (makeMatch && modelMatch) {
        const startIdx = makeMatch.index ?? 0;
        const snippet = l.slice(startIdx, Math.min(l.length, startIdx + 55));
        pushVehicle(snippet, 75);
      }
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => b.score - a.score || b.value.length - a.value.length);
    return candidates[0].value;
  }

  // Final full-text fallback lookup for popular Make + Model combinations
  const POPULAR_MAKES_MODELS = [
    'HONDA CITY',
    'HONDA AMAZE',
    'HONDA CIVIC',
    'HONDA ACTIVA',
    'HONDA SHINE',
    'HERO SPLENDOR',
    'HERO PASSION',
    'HERO HF DELUXE',
    'BAJAJ PULSAR',
    'BAJAJ PLATINA',
    'TVS JUPITER',
    'TVS APACHE',
    'ROYAL ENFIELD CLASSIC',
    'TOYOTA FORTUNER',
    'TOYOTA INNOVA',
    'MARUTI SWIFT',
    'MARUTI BALENO',
    'MARUTI DZIRE',
    'MARUTI WAGON R',
    'MARUTI BREZZA',
    'MARUTI ERTIGA',
    'HYUNDAI CRETA',
    'HYUNDAI VENUE',
    'HYUNDAI VERNA',
    'HYUNDAI I20',
    'HYUNDAI GRAND I10',
    'TATA NEXON',
    'TATA PUNCH',
    'TATA HARRIER',
    'TATA TIAGO',
    'MAHINDRA THAR',
    'MAHINDRA SCORPIO',
    'MAHINDRA BOLERO',
    'KIA SONET',
    'KIA SELTOS',
  ];
  for (const km of POPULAR_MAKES_MODELS) {
    if (new RegExp('\\b' + km.replace(/\s+/g, '\\s+') + '\\b', 'i').test(text)) {
      return km;
    }
  }

  return '';
}

/**
 * Detects known insurance company, giving priority to user-defined companies in Settings,
 * then built-in IRDAI insurers, and dynamically extracts any general insurance company name.
 */
export function extractInsuranceCompany(
  text: string,
  userCompanies?: string[],
  fileName?: string,
  lines?: string[],
): string {
  // 1. Check user-configured dynamic companies from Settings
  if (Array.isArray(userCompanies)) {
    for (const comp of userCompanies) {
      const trimmed = comp.trim();
      if (trimmed.length >= 3) {
        const rx = new RegExp('\\b' + trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
        if (rx.test(text) || (fileName && rx.test(fileName))) {
          return trimmed;
        }
      }
    }
  }

  // 2. Check built-in insurance companies
  for (const comp of KNOWN_INSURANCE_COMPANIES) {
    for (const pat of comp.patterns) {
      if (pat.test(text) || (fileName && pat.test(fileName))) {
        // If user has a matching company name in their custom list (e.g. user saved 'Shreeram Insurance' or 'Shriram General'), prefer user's exact name
        if (Array.isArray(userCompanies)) {
          const userMatch = userCompanies.find((uc) => pat.test(uc));
          if (userMatch) return userMatch;
        }
        return comp.name;
      }
    }
  }

  // 3. Dynamic regex extraction for any company name in header lines
  const searchLines = lines ? lines.slice(0, 20) : text.split('\n').slice(0, 20);
  for (const l of searchLines) {
    const dynMatch = l.match(/\b([A-Z][A-Za-z0-9&.\s]{2,30}?)\s+(?:General\s*Insurance|Life\s*Insurance|Assurance|Health\s*Insurance)(?:\s*(?:Company|Co\.?|Ltd\.?|Limited))?\b/i);
    if (dynMatch && dynMatch[1]) {
      const candidate = dynMatch[1].trim();
      if (!/^(?:the|an|all|certificate|schedule|welcome|dear|policy|motor|vehicle)$/i.test(candidate)) {
        return `${candidate} Insurance`;
      }
    }
  }

  return 'General Insurance';
}

/**
 * Parses Expiry / Due date from text.
 * Formats: DD/MM/YYYY, DD-MM-YYYY, DD-MMM-YYYY (with optional whitespace)
 */
export function extractExpiryDate(text: string): string | null {
  const patterns = [
    // 1. Explicit Expiry Date / Date of Expiry / Valid Till / Valid Upto
    /(?:date\s*of\s*expiry|expiry\s*date|valid\s*(?:till|upto|up\s*to)|policy\s*end\s*date|cover\s*end\s*date|due\s*date)\s*[:\-]?\s*([0-3]?[0-9]\s*[\/\-.]\s*(?:[0-1]?[0-9]|[A-Za-z]{3})\s*[\/\-.]\s*20[2-3][0-9])/i,

    // 2. To Midnight of / To 23:59 Hrs of / To Midnight: 14/10/2025
    /\bto\s*(?:midnight|\d{1,2}[:.]\d{2}(?:[:.]\d{2})?\s*(?:hrs|hours)?)?\s*(?:of|on)?\s*[:\-]?\s*([0-3]?[0-9]\s*[\/\-.]\s*(?:[0-1]?[0-9]|[A-Za-z]{3})\s*[\/\-.]\s*20[2-3][0-9])/i,

    // 3. Range format: From <DATE> To <DATE>
    /(?:period\s*of\s*insurance|policy\s*period|period\s*of\s*cover)?.*?from\s*[:\-]?\s*[0-3]?[0-9][\/\-.][0-1A-Za-z]{2,3}[\/\-.]20[2-3][0-9].*?\bto\b(?:\s*midnight|\s*\d{1,2}[:.]\d{2})?(?:\s*(?:of|on))?\s*[:\-]?\s*([0-3]?[0-9]\s*[\/\-.]\s*(?:[0-1]?[0-9]|[A-Za-z]{3})\s*[\/\-.]\s*20[2-3][0-9])/i,

    // 4. Standard 'to DD/MM/YYYY'
    /\bto\b\s*[:\-]?\s*([0-3]?[0-9]\s*[\/\-.]\s*(?:[0-1]?[0-9]|[A-Za-z]{3})\s*[\/\-.]\s*20[2-3][0-9])/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      const normalized = match[1].replace(/\s+/g, '');
      const parsed = parseDateToISO(normalized);
      if (parsed) return parsed;
    }
  }

  // Fallback: look for dates between 2024 and 2035 in the text
  const dateRegex = /\b([0-3]?[0-9])\s*[\/\-.]\s*([0-1]?[0-9]|[A-Za-z]{3})\s*[\/\-.]\s*(202[4-9]|203[0-5])\b/g;
  const matches = [...text.matchAll(dateRegex)];
  if (matches.length > 0) {
    const last = matches[matches.length - 1];
    const normalized = `${last[1]}-${last[2]}-${last[3]}`;
    return parseDateToISO(normalized);
  }

  return null;
}

function parseDateToISO(dateStr: string): string | null {
  const parts = dateStr.split(/[\/\-.]/);
  if (parts.length !== 3) return null;

  let day = parseInt(parts[0], 10);
  let monthStr = parts[1];
  let year = parseInt(parts[2], 10);

  let month = 0;
  if (/^[0-9]+$/.test(monthStr)) {
    month = parseInt(monthStr, 10);
  } else {
    const monthNames: Record<string, number> = {
      jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
      jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
    };
    month = monthNames[monthStr.toLowerCase().substring(0, 3)] || 1;
  }

  if (isNaN(day) || isNaN(month) || isNaN(year) || day < 1 || day > 31 || month < 1 || month > 12) {
    return null;
  }

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/**
 * Extracts Policy Number with multi-line pattern matching
 */
export function extractPolicyNumber(lines: string[], text: string): string | undefined {
  const policyLabelRegex = /(?:policy\s*(?:schedule\s*)?(?:no\.?|number|num\.?)|certificate\s*(?:no\.?|number)|policy\s*[\/&]\s*certificate\s*(?:no\.?|number)?|certificate\s*[\/&]\s*policy\s*(?:no\.?|number)?|certificate\s*of\s*insurance\s*(?:and\s*policy\s*no\.?)?)/i;

  // 1. Line-by-line inspection (handles labels with value on same line or next line)
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];

    if (policyLabelRegex.test(l)) {
      // 1a. Value on same line: e.g. 'Policy No. : 10003/31/24/000000' or 'Policy No: D000123456/0000'
      const sameLineMatch = l.match(/(?:policy\s*(?:schedule\s*)?(?:no\.?|number|num\.?)|certificate\s*(?:no\.?|number)|policy\s*[\/&]\s*certificate\s*(?:no\.?|number)?|certificate\s*[\/&]\s*policy\s*(?:no\.?|number)?|certificate\s*of\s*insurance\s*(?:and\s*policy\s*no\.?)?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/-]{5,35})/i);
      if (sameLineMatch && sameLineMatch[1]) {
        const clean = sameLineMatch[1].replace(/[\s/]+$/, '').trim();
        if (!/^(?:policy|certificate|period|insurance|schedule|details|number)$/i.test(clean) && clean.length >= 6) {
          return clean;
        }
      }

      // 1b. Value on next line: e.g. label on line i, '10003/31/24/000000' on line i+1
      if (i + 1 < lines.length) {
        const nextL = lines[i + 1].trim();
        const nextMatch = nextL.match(/^([A-Z0-9][A-Z0-9\/-]{5,35})\b/);
        if (nextMatch && nextMatch[1]) {
          const clean = nextMatch[1].replace(/[\s/]+$/, '').trim();
          if (!/^(?:policy|certificate|period|insurance|schedule|details|number)$/i.test(clean) && clean.length >= 6) {
            return clean;
          }
        }
      }
    }
  }

  // 2. Full text regex fallback
  const regex = /(?:policy\s*(?:schedule\s*)?(?:no\.?|number|num\.?)|certificate\s*(?:no\.?|number)|policy\s*[\/&]\s*certificate\s*(?:no\.?|number)?)\s*[:\-]?\s*([A-Z0-9][A-Z0-9\/-]{5,35})/i;
  const match = text.match(regex);
  if (match && match[1]) {
    const clean = match[1].replace(/[\s/]+$/, '').trim();
    if (!/^(?:policy|certificate|period|insurance|schedule|details|number)$/i.test(clean) && clean.length >= 6) {
      return clean;
    }
  }

  return undefined;
}

/**
 * Extracts optional unmasked 10-digit mobile number for the client if present
 */
export function extractClientPhone(lines: string[], _text?: string): string | undefined {
  for (const l of lines) {
    // Only match client/insured mobile, skip partner/agent lines
    if (/partner|agent|intermediary|office/i.test(l)) continue;
    const match = l.match(/\b(?:mobile|phone|contact)\s*(?:no|number)?\.?\s*[:\-]?\s*([6-9][0-9]{9})\b/i);
    if (match && match[1]) {
      return match[1];
    }
  }
  return undefined;
}

export interface ParsedInsurancePdfResult {
  record: PendingInsuranceRecord | null;
  fullText: string;
}

/**
 * Parses full insurance data from PDF ArrayBuffer and also returns extracted plain text.
 */
export async function parseInsurancePDFWithText(
  buffer: ArrayBuffer,
  defaultYear: string,
  branchId: BranchId,
  fileName?: string,
  userCompanies?: string[],
): Promise<ParsedInsurancePdfResult> {
  let fullText = '';
  let lines: string[] = [];
  try {
    const extracted = await extractTextAndLinesFromPDF(buffer);
    fullText = extracted.fullText;
    lines = extracted.lines;
  } catch (err) {
    console.warn('[PDFParser] Warning reading PDF stream:', fileName, err);
  }

  // 1. Extract vehicle number from text or file name
  let vehicleNumber = extractVehicleNumber(fullText, fileName);
  if (!vehicleNumber) {
    const baseName = fileName ? fileName.replace(/\.pdf$/i, '').trim().toUpperCase() : '';
    vehicleNumber = baseName ? baseName.slice(0, 16) : `POL-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  // 2. Extract Client name
  const clientName = extractClientName(lines, fullText, fileName);

  // 3. Extract Expiry date
  const parsedYear = parseInt(defaultYear, 10);
  const fallbackYear = !isNaN(parsedYear) ? parsedYear + 1 : 2028;
  const expiryDate = extractExpiryDate(fullText) || `${fallbackYear}-11-20`;

  // 4. Extract Insurance Company (with dynamic user company & generic fallback support)
  const insuranceCompany = extractInsuranceCompany(fullText, userCompanies, fileName, lines);

  // 5. Extract Policy number
  const policyNumber = extractPolicyNumber(lines, fullText);

  // 6. Extract Vehicle Make / Model
  const vehicleDetails = extractVehicleDetails(lines, fullText);

  // 7. Auto-populate notes with Vehicle Details & Policy Number
  let notes: string | undefined = undefined;
  if (vehicleDetails && policyNumber) {
    notes = `${vehicleDetails} • Policy: ${policyNumber}`;
  } else if (vehicleDetails) {
    notes = vehicleDetails;
  } else if (policyNumber) {
    notes = `Policy: ${policyNumber}`;
  }

  // 8. Try extracting client phone if unmasked
  const detectedPhone = extractClientPhone(lines, fullText) || '';

  const uniqueSuffix = Math.random().toString(36).substring(2, 7);

  return {
    fullText,
    record: {
      id: `pending_${vehicleNumber}_${Date.now()}_${uniqueSuffix}`,
      branchId,
      year: defaultYear,
      vehicleNumber,
      clientName: clientName.trim().toUpperCase(),
      phoneNumber: detectedPhone,
      expiryDate,
      insuranceCompany,
      policyNumber,
      vehicleDetails: vehicleDetails || undefined,
      notes,
      scannedAt: Date.now(),
      sourceFileName: fileName,
    },
  };
}

/**
 * Parses full insurance data from PDF ArrayBuffer
 */
export async function parseInsurancePDF(
  buffer: ArrayBuffer,
  defaultYear: string,
  branchId: BranchId,
  fileName?: string,
  userCompanies?: string[],
): Promise<PendingInsuranceRecord | null> {
  const { record } = await parseInsurancePDFWithText(buffer, defaultYear, branchId, fileName, userCompanies);
  return record;
}
