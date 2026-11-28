import { ClientRecord, PendingInsuranceRecord, YearData } from '../types';

/**
 * Standardizes vehicle numbers by stripping spaces, hyphens, and punctuation,
 * and normalizing single digit RTO codes (e.g. GJ3 -> GJ03).
 */
export const normalizeVehicleNumber = (raw?: string | null): string => {
  if (!raw) return '';
  let cleaned = raw.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  // If single digit RTO (e.g. GJ3AB1234 -> GJ03AB1234)
  if (/^[A-Z]{2}[0-9][A-Z]/.test(cleaned)) {
    cleaned = cleaned.slice(0, 2) + '0' + cleaned.slice(2);
  }
  return cleaned;
};

/**
 * Normalizes person name by lowercasing and stripping punctuation.
 */
export const normalizePersonName = (raw?: string | null): string => {
  if (!raw) return '';
  return raw
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
};

const HONORIFICS = new Set([
  'mr',
  'mrs',
  'ms',
  'shree',
  'shri',
  'kumar',
  'kumari',
  'bhai',
  'ben',
  'babu',
  'client',
  'unknown',
  'insured',
  'ji',
  'auto',
]);

/**
 * Extracts significant name tokens (words >= 3 letters not in honorific list).
 */
export const extractSignificantTokens = (name: string): string[] => {
  const norm = normalizePersonName(name);
  return norm
    .split(' ')
    .map((w) => w.trim())
    .filter((w) => w.length >= 3 && !HONORIFICS.has(w));
};

export interface NameComparisonResult {
  matches: boolean;
  isDifferentOwner: boolean;
  sharedTokens: string[];
}

/**
 * Compares two client names to see if they represent the same client or a different owner.
 */
export const compareClientNames = (scannedName: string, existingName: string): NameComparisonResult => {
  const normA = normalizePersonName(scannedName);
  const normB = normalizePersonName(existingName);

  // If either name is generic/unknown, we cannot claim it's a different owner
  if (
    !normA ||
    normA === 'unknown client' ||
    normA === 'client' ||
    !normB ||
    normB === 'unknown client' ||
    normB === 'client'
  ) {
    return { matches: true, isDifferentOwner: false, sharedTokens: [] };
  }

  // Exact or substring match
  if (normA === normB || normA.includes(normB) || normB.includes(normA)) {
    return { matches: true, isDifferentOwner: false, sharedTokens: [normA] };
  }

  const tokensA = extractSignificantTokens(normA);
  const tokensB = extractSignificantTokens(normB);

  // If one of them has no significant tokens, treat as matching
  if (tokensA.length === 0 || tokensB.length === 0) {
    return { matches: true, isDifferentOwner: false, sharedTokens: [] };
  }

  const setB = new Set(tokensB);
  const shared = tokensA.filter((t) => setB.has(t));

  if (shared.length > 0) {
    return { matches: true, isDifferentOwner: false, sharedTokens: shared };
  }

  // If both names have 2 or more distinct significant words and share 0 words, they are likely different owners
  if (tokensA.length >= 2 && tokensB.length >= 2) {
    return { matches: false, isDifferentOwner: true, sharedTokens: [] };
  }

  // If 1 word vs 1 word and completely different
  if (tokensA.length >= 1 && tokensB.length >= 1 && shared.length === 0) {
    return { matches: false, isDifferentOwner: true, sharedTokens: [] };
  }

  return { matches: true, isDifferentOwner: false, sharedTokens: [] };
};

export interface PreviousYearMatchResult {
  matched: boolean;
  matchedYear?: string;
  matchedRecord?: ClientRecord;
  suggestedPhone?: string;
  isHighConfidence: boolean;
  isDifferentOwner: boolean;
  previousOwnerName?: string;
}

/**
 * Searches previous years (most recent first) for a record matching the vehicle number.
 */
export const findPreviousYearMatch = (
  vehicleNumber: string,
  clientName: string,
  yearDataList: YearData[],
  currentYear?: string,
): PreviousYearMatchResult => {
  const targetVeh = normalizeVehicleNumber(vehicleNumber);
  if (!targetVeh) return { matched: false, isHighConfidence: false, isDifferentOwner: false };

  // Sort years descending, prioritizing years before currentYear
  const sortedYears = [...yearDataList].sort((a, b) => {
    const numA = parseInt(a.year, 10) || 0;
    const numB = parseInt(b.year, 10) || 0;
    return numB - numA;
  });

  const currYearNum = currentYear ? parseInt(currentYear, 10) || 9999 : 9999;
  const previousYears = sortedYears.filter((y) => {
    const n = parseInt(y.year, 10) || 0;
    return n < currYearNum;
  });
  const otherYears = sortedYears.filter((y) => y.year !== currentYear && !previousYears.includes(y));

  const searchList = [...previousYears, ...otherYears];

  for (const yearItem of searchList) {
    const found = yearItem.records.find(
      (r) => normalizeVehicleNumber(r.vehicleNumber) === targetVeh,
    );
    if (found) {
      const cleanedPhone = (found.phoneNumber || '').replace(/\D/g, '').slice(0, 10);
      const nameCheck = compareClientNames(clientName, found.clientName);

      if (nameCheck.isDifferentOwner) {
        return {
          matched: true,
          matchedYear: yearItem.year,
          matchedRecord: found,
          suggestedPhone: undefined,
          isHighConfidence: false,
          isDifferentOwner: true,
          previousOwnerName: found.clientName,
        };
      }

      if (cleanedPhone.length === 10) {
        return {
          matched: true,
          matchedYear: yearItem.year,
          matchedRecord: found,
          suggestedPhone: cleanedPhone,
          isHighConfidence: true,
          isDifferentOwner: false,
          previousOwnerName: found.clientName,
        };
      }
    }
  }

  return { matched: false, isHighConfidence: false, isDifferentOwner: false };
};

export interface ProcessedScanResult {
  autoApprovedRecords: {
    clientRecord: ClientRecord;
    originalPending: PendingInsuranceRecord;
    matchedYear: string;
  }[];
  pendingRecordsToAdd: PendingInsuranceRecord[];
  summary: {
    totalScanned: number;
    autoApproved: number;
    addedToPending: number;
    duplicatesSkipped: number;
  };
}

/**
 * Processes freshly scanned policy records:
 * - Checks against current year to avoid duplicating already approved policies
 * - For matching vehicles with matching names, auto-approves or pre-fills phone number
 * - For different owners, flags with a warning
 */
export const processScannedPolicies = ({
  scannedRecords,
  yearDataList,
  currentYear,
  autoApproveRenewals = true,
}: {
  scannedRecords: PendingInsuranceRecord[];
  yearDataList: YearData[];
  currentYear: string;
  autoApproveRenewals?: boolean;
}): ProcessedScanResult => {
  const currentYearRecords = yearDataList.find((y) => y.year === currentYear)?.records || [];
  const currentYearVehicles = new Set(
    currentYearRecords.map((r) => normalizeVehicleNumber(r.vehicleNumber)),
  );

  const autoApprovedRecords: {
    clientRecord: ClientRecord;
    originalPending: PendingInsuranceRecord;
    matchedYear: string;
  }[] = [];
  const pendingRecordsToAdd: PendingInsuranceRecord[] = [];
  let duplicatesSkipped = 0;

  for (const scanned of scannedRecords) {
    const normVeh = normalizeVehicleNumber(scanned.vehicleNumber);

    // If already in current year with the same vehicle number
    if (currentYearVehicles.has(normVeh)) {
      duplicatesSkipped++;
      continue;
    }

    const match = findPreviousYearMatch(scanned.vehicleNumber, scanned.clientName, yearDataList, currentYear);

    if (match.matched && match.isHighConfidence && match.suggestedPhone) {
      if (autoApproveRenewals) {
        // Build approved ClientRecord
        const derivedVehicleModel =
          scanned.vehicleDetails ||
          (scanned.notes
            ? scanned.notes
                .replace(/\s*\(Policy:.*?\)/i, '')
                .replace(/\s*•\s*Policy:.*$/i, '')
                .trim()
            : undefined) ||
          match.matchedRecord?.insurance?.vehicleDetails;

        const autoNotes = [
          scanned.policyNumber ? `Policy: ${scanned.policyNumber}` : '',
          `Auto-renewed from ${match.matchedYear}`,
        ]
          .filter(Boolean)
          .join(' • ');

        const effectiveClientName =
          scanned.clientName && scanned.clientName !== 'Unknown Client'
            ? scanned.clientName
            : match.matchedRecord?.clientName || 'Client';

        const clientRecord: ClientRecord = {
          id: `client_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
          vehicleNumber: scanned.vehicleNumber.trim().toUpperCase(),
          clientName: effectiveClientName.trim().toUpperCase(),
          phoneNumber: match.suggestedPhone,
          insurance: {
            expiryDate: scanned.expiryDate,
            insuranceCompany: scanned.insuranceCompany,
            policyNumber: scanned.policyNumber,
            vehicleDetails: derivedVehicleModel,
            notes: autoNotes,
            notified: false,
          },
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

        autoApprovedRecords.push({
          clientRecord,
          originalPending: scanned,
          matchedYear: match.matchedYear || '',
        });

        // Add to currentYearVehicles so subsequent items in this same scan won't duplicate
        currentYearVehicles.add(normVeh);
        continue;
      } else {
        // Pre-fill phone number in pending record
        pendingRecordsToAdd.push({
          ...scanned,
          phoneNumber: match.suggestedPhone,
          autoMatchedFromYear: match.matchedYear,
        });
        continue;
      }
    }

    if (match.matched && match.isDifferentOwner) {
      pendingRecordsToAdd.push({
        ...scanned,
        previousOwnerWarning: `Previous owner (${match.matchedYear}): ${match.previousOwnerName}`,
      });
      continue;
    }

    // Brand new client
    pendingRecordsToAdd.push(scanned);
  }

  return {
    autoApprovedRecords,
    pendingRecordsToAdd,
    summary: {
      totalScanned: scannedRecords.length,
      autoApproved: autoApprovedRecords.length,
      addedToPending: pendingRecordsToAdd.length,
      duplicatesSkipped,
    },
  };
};
