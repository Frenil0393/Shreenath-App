const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const esbuild = require('esbuild');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'shreenath-parser-check-'));
const parserOut = path.join(tmpDir, 'pdfInsuranceParser.cjs');
const yearOut = path.join(tmpDir, 'yearData.cjs');
const shardsOut = path.join(tmpDir, 'firestoreShards.cjs');

const stubPdfJsPlugin = {
  name: 'stub-pdfjs',
  setup(build) {
    build.onResolve({ filter: /^pdfjs-dist/ }, (args) => ({
      path: args.path,
      namespace: 'pdfjs-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'pdfjs-stub' }, () => ({
      contents: 'module.exports = { GlobalWorkerOptions: {}, getDocument: () => ({ promise: Promise.reject(new Error("stub")) }) };',
      loader: 'js',
    }));
  },
};

const stubFirebasePlugin = {
  name: 'stub-firebase',
  setup(build) {
    build.onResolve({ filter: /^(firebase\/firestore|.*\/lib\/firebase)$/ }, (args) => ({
      path: args.path,
      namespace: 'firebase-stub',
    }));
    build.onLoad({ filter: /.*/, namespace: 'firebase-stub' }, () => ({
      contents: 'module.exports = { firebaseFirestore: null, isFirebaseConfigured: false };',
      loader: 'js',
    }));
  },
};

async function main() {
  await esbuild.build({
    entryPoints: [path.resolve('src/utils/pdfInsuranceParser.ts')],
    outfile: parserOut,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    plugins: [stubPdfJsPlugin],
  });

  esbuild.buildSync({
    entryPoints: [path.resolve('src/utils/yearData.ts')],
    outfile: yearOut,
    bundle: true,
    platform: 'node',
    format: 'cjs',
  });

  await esbuild.build({
    entryPoints: [path.resolve('src/services/firestoreShards.ts')],
    outfile: shardsOut,
    bundle: true,
    platform: 'node',
    format: 'cjs',
    plugins: [stubFirebasePlugin],
  });

  const {
    extractClientName,
    extractVehicleDetails,
    extractInsuranceCompany,
    extractVehicleNumber,
  } = require(parserOut);
  const { canonicalizeYearData } = require(yearOut);
  const { buildChunkMap, hashString } = require(shardsOut);

const cases = [
  {
    name: 'Zuno General removes MR., INSURED ADD, and ignores Variant column header',
    lines: [
      'Zuno General Insurance Limited',
      'Policy No: 1000514563',
      'Insured Name : MR. SOJITRA Jasminbhai MOHANBHAI INSURED ADD : AT POST JAMKANDORNA',
      'Registration No: GJ13CC2966',
      'Make / Model / Variant',
      'MARUTI SUZUKI BALENO ZETA PETROL',
      'Valid Till : 12/05/2027',
    ],
    fileName: 'GJ13CC-2966.pdf',
    expectClient: 'SOJITRA Jasminbhai MOHANBHAI',
    expectVehicle: 'MARUTI SUZUKI BALENO ZETA',
    expectCompany: 'Zuno General',
  },
  {
    name: 'Zuno / Edelweiss rejects standalone Variant placeholder when real Make/Model is on separate line',
    lines: [
      'Edelweiss General Insurance Company Limited',
      'Name of Insured: PATEL PANKAJ SANTOSH Insured Add: RAJKOT 360001',
      'Model / Variant : Variant',
      'Make : HYUNDAI Model : I20 SPORTZ 1.2 PETROL',
      'Reg. No. GJ03AB4455',
    ],
    expectClient: 'PATEL PANKAJ SANTOSH',
    expectVehicle: 'HYUNDAI I20 SPORTZ 1.2',
    expectCompany: 'Zuno General',
  },
  {
    name: 'Preserves SANTOSH & PANKAJ substrings (no naive indexOf("to") or indexOf("pan"))',
    lines: [
      'HDFC ERGO General Insurance Company Ltd.',
      'Insured Name : MR. PANKAJBHAI SANTOSH KUMAR Insured Address: Jamkandorna',
      'Make & Model : HONDA / ACTIVA 6G DLX',
      'Registration No : GJ03CD9988',
    ],
    expectClient: 'PANKAJBHAI SANTOSH KUMAR',
    expectVehicle: 'HONDA ACTIVA 6G DLX',
    expectCompany: 'HDFC ERGO',
  },
  {
    name: 'Go Digit extracts full Make + Model across wrapped lines & standalone Name line',
    lines: [
      'Go Digit General Insurance Ltd',
      'Name JAYESH KARMAN SOLANKI',
      'Partner Code 123456',
      'Vehicle Registration No GJ12J4218',
      'Make HYUNDAI',
      'Model/Vehicle Variant (Sub-Type) GRAND I10 NIOS SPORTZ',
    ],
    fileName: 'GJ12J-4218.pdf',
    expectClient: 'JAYESH KARMAN SOLANKI',
    expectVehicle: 'HYUNDAI GRAND I10 NIOS SPORTZ',
    expectCompany: 'Go Digit',
  },
  {
    name: 'Go Digit never stops on bare Make HYUNDAI when Model is lower on another line',
    lines: [
      'Go Digit General Insurance Limited',
      'Name TEJABHAI NANJIBHAI PIPALVA Partner Code 9900',
      'Make HYUNDAI',
      'Fuel Type PETROL',
      'Mfg Year 2022',
      'Registration No GJ03KR9527',
      'Model / Variant : VENUE SX 1.2',
    ],
    expectClient: 'TEJABHAI NANJIBHAI PIPALVA',
    expectVehicle: 'HYUNDAI VENUE SX 1.2',
    expectCompany: 'Go Digit',
  },
  {
    name: 'Bajaj Allianz private car / two-wheeler table row across Indian states',
    lines: [
      'Bajaj Allianz General Insurance Co. Ltd.',
      'Insured Name : Bambhania Ravi Kiranbhai',
      'Policy No : 12-1805-0007536387-00',
      'GJ - 03 - CA - 9497 JANUARY/2008 HYUNDAI SANTRO XING GLS 1086 5 PETROL(P)',
    ],
    expectClient: 'Bambhania Ravi Kiranbhai',
    expectVehicle: 'HYUNDAI SANTRO XING GLS',
    expectCompany: 'Bajaj Allianz',
  },
  {
    name: 'Bajaj Allianz wrapped spec row without state prefix on vehicle line',
    lines: [
      'Bajaj Allianz General Insurance',
      'Name of Insured : SHRI RAMESHBHAI VAGHELA INSURED',
      'Registration Number : GJ03AB1122',
      'HERO MOTOCORP SPLENDOR PLUS 97 2 PETROL',
    ],
    expectClient: 'RAMESHBHAI VAGHELA',
    expectVehicle: 'HERO MOTOCORP SPLENDOR PLUS',
    expectCompany: 'Bajaj Allianz',
  },
  {
    name: 'ICICI Lombard two-line label and value for Insured & Make/Model',
    lines: [
      'ICICI Lombard General Insurance Company Limited',
      'Name of the Insured :',
      'MRS. GEETABEN KANJIBHAI PARMAR',
      'Make & Model :',
      'TVS MOTOR JUPITER 125',
      'Vehicle Reg. No: GJ03PQ7788',
    ],
    expectClient: 'GEETABEN KANJIBHAI PARMAR',
    expectVehicle: 'TVS MOTOR JUPITER 125',
    expectCompany: 'ICICI Lombard',
  },
  {
    name: 'Royal Sundaram Commercial Vehicle Model Description',
    lines: [
      'Royal Sundaram General Insurance',
      'Insured Name: DAMOBHAI KALUBHAI CHUHAN',
      'Registration Number GJ14T4396 Model Description LPT 909 Ex2 CAB Gross Vehicle Weight 9000',
    ],
    expectClient: 'DAMOBHAI KALUBHAI CHUHAN',
    expectVehicle: 'Tata LPT 909 Ex2 CAB',
    expectCompany: 'Royal Sundaram',
  },
  {
    name: 'Tata AIG tabular header row -> value row & ignores Tata AIG company keyword as make',
    lines: [
      'Tata AIG General Insurance Company Limited',
      'Intermediary Name : SHREE AUTO AGENCY',
      'Policyholder Name : KISHORBHAI DEVJIBHAI CHAVDA',
      'Make Model Variant CC Fuel',
      'MARUTI SUZUKI ERTIGA VXI CNG 1462 CNG',
      'Reg No : GJ03MN1020',
    ],
    expectClient: 'KISHORBHAI DEVJIBHAI CHAVDA',
    expectVehicle: 'MARUTI SUZUKI ERTIGA VXI',
    expectCompany: 'Tata AIG',
  },
  {
    name: 'Shriram General multi-label line with Insured / Proposer and S/O truncation',
    lines: [
      'Shriram General Insurance Company Limited',
      'Name of the Insured / Proposer : PATEL VIVEKBHAI S/O MANSUKHBHAI AT POST DHORAJI',
      'Vehicle Make / Model : BAJAJ / PULSAR 150 DTS-I',
      'Reg No : GJ03JK5544',
    ],
    expectClient: 'PATEL VIVEKBHAI',
    expectVehicle: 'BAJAJ PULSAR 150 DTS-I',
    expectCompany: 'Shriram General',
  },
  {
    name: 'IFFCO Tokio Tractor schedule does not pick Agent Name',
    lines: [
      'IFFCO-Tokio General Insurance Co. Ltd.',
      'Agent Name : PRAVINBHAI AGENT',
      'Insured Name & Address : HARJIBHAI MAGANBHAI KAKADIYA ADD: VILLAGE MOTI MARAD',
      'Make / Model : SWARAJ 744 FE',
      'Reg. No. : GJ03H8899',
    ],
    expectClient: 'HARJIBHAI MAGANBHAI KAKADIYA',
    expectVehicle: 'SWARAJ 744 FE',
    expectCompany: 'IFFCO Tokio',
  },
  {
    name: 'Royal Sundaram Make of the Vehicle never leaks "of the Vehicle" prefix',
    lines: [
      'Royal Sundaram General Insurance Co. Limited',
      'Insured & Vehicle Details',
      'Name of the Insured CHAVDA KANTIBHAI',
      'Vehicle Registration No. GJ01KP4137 Vehicle Registration Date 12/04/2012',
      'Make of the Vehicle MARUTI SUZUKI Model Description SWIFT DZIRE VXI O BSIV',
      'Vehicle Make/Model : MARUTI SUZUKI/ SWIFT DZIRE VXI O Fuel Type : Petrol',
    ],
    fileName: 'GJ01KP-4137.pdf',
    expectClient: 'CHAVDA KANTIBHAI',
    expectVehicle: 'MARUTI SUZUKI SWIFT DZIRE VXI O',
    expectCompany: 'Royal Sundaram',
  },
];

for (const tc of cases) {
  const fullText = tc.lines.join('\n');
  const gotClient = extractClientName(tc.lines, fullText, tc.fileName);
  const gotVehicle = extractVehicleDetails(tc.lines, fullText);
  const gotCompany = extractInsuranceCompany(fullText, undefined, tc.fileName, tc.lines);
  assert.strictEqual(gotClient, tc.expectClient, `${tc.name} (clientName): got "${gotClient}"`);
  assert.strictEqual(gotVehicle, tc.expectVehicle, `${tc.name} (vehicleDetails): got "${gotVehicle}"`);
  assert.strictEqual(gotCompany, tc.expectCompany, `${tc.name} (insuranceCompany): got "${gotCompany}"`);
  assert.ok(extractVehicleNumber(fullText, tc.fileName), `${tc.name}: expected valid vehicleNumber`);
  console.log(`PASS ${tc.name}`);
}

// Verify policyNumber preservation in canonicalizeYearData & deterministic sharding
const sampleYears = [
  {
    year: '2027',
    records: Array.from({ length: 850 }, (_, idx) => ({
      id: `rec-${idx}`,
      vehicleNumber: `GJ03AT${String(1000 + idx).padStart(4, '0')}`,
      clientName: `CLIENT ${idx}`,
      phoneNumber: '',
      insurance: {
        expiryDate: '2027-06-15',
        insuranceCompany: 'Go Digit',
        policyNumber: `POL-${idx}`,
        vehicleDetails: 'HONDA ACTIVA 6G',
      },
      createdAt: 1700000000000,
      updatedAt: 1700000000000,
    })),
  },
];
const canon = canonicalizeYearData(sampleYears);
assert.strictEqual(canon[0].records[0].insurance.policyNumber, 'POL-0', 'policyNumber preserved');
const chunks = buildChunkMap(
  canon.map((y) => ({
    key: y.year,
    items: y.records,
    toPayload: (slice) => ({ year: y.year, records: slice }),
  })),
);
assert.strictEqual(chunks.size, 3, '850 records shard into 3 chunks (400 + 400 + 50)');
for (const [id, data] of chunks.entries()) {
  const bytes = Buffer.byteLength(JSON.stringify(data), 'utf8');
  assert.ok(bytes < 250000, `Chunk ${id} size (${bytes} B) stays far below 1 MiB limit`);
  assert.strictEqual(typeof hashString(id), 'string');
}
  console.log(`PASS Firestore sharding split 850 records into ${chunks.size} compact chunks`);
  console.log(`${cases.length + 1} PDF & Firebase checks passed.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });
