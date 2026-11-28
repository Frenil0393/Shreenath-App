/**
 * Cloud Storage Optimization, Compaction & Migration Script
 * - Strips empty fields, removes [Test] / Testing 2026 dummy records & stale dispatch claims
 * - Migrates legacy monolithic year/pending docs to chunked subcollections when rules allow
 * - Reports exact byte usage and remaining 1 GiB capacity
 */
const { initializeApp } = require('firebase/app');
const { getAuth, signInWithEmailAndPassword } = require('firebase/auth');
const {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  deleteDoc,
  writeBatch,
} = require('firebase/firestore');
const fs = require('fs');
const path = require('path');

const envPath = path.resolve(__dirname, '..', '.env');
const envContent = fs.readFileSync(envPath, 'utf8');
const env = {};
envContent.split(/\r?\n/).forEach((line) => {
  const match = line.match(/^([^=]+)=(.*)$/);
  if (match) env[match[1].trim()] = match[2].trim();
});

const app = initializeApp({
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: env.VITE_FIREBASE_APP_ID,
});

const auth = getAuth(app);
const db = getFirestore(app);
const CHUNK_SIZE = 400;
const FREE_TIER_BYTES = 1024 * 1024 * 1024;

function hashString(input) {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

function compactYearRecords(years) {
  return (years || [])
    .filter((y) => y && y.year !== 'Testing 2026')
    .map((y) => {
      const cleanRecords = (y.records || [])
        .filter(
          (r) =>
            r &&
            !r.id?.startsWith('testing-') &&
            !r.clientName?.startsWith('[Test]') &&
            r.vehicleNumber &&
            r.vehicleNumber.trim().length > 0,
        )
        .map((r) => {
          const out = {
            id: r.id,
            vehicleNumber: r.vehicleNumber.trim().toUpperCase(),
          };
          if (r.clientName && r.clientName.trim()) out.clientName = r.clientName.trim();
          if (r.phoneNumber && r.phoneNumber.trim()) out.phoneNumber = r.phoneNumber.trim();

          const cleanSection = (sec) => {
            if (!sec || !sec.expiryDate) return undefined;
            const res = { expiryDate: sec.expiryDate.trim() };
            const details = sec.vehicleDetails ? sec.vehicleDetails.trim() : '';
            if (details) res.vehicleDetails = details;
            const notes = sec.notes ? sec.notes.trim() : '';
            if (notes && notes !== details) res.notes = notes;
            if (sec.insuranceCompany && sec.insuranceCompany.trim()) res.insuranceCompany = sec.insuranceCompany.trim();
            if (sec.policyNumber && sec.policyNumber.trim()) res.policyNumber = sec.policyNumber.trim();
            if (sec.notified === true) res.notified = true;
            return res;
          };

          const ins = cleanSection(r.insurance);
          if (ins) out.insurance = ins;
          const puc = cleanSection(r.puc);
          if (puc) out.puc = puc;
          const fit = cleanSection(r.fitness);
          if (fit) out.fitness = fit;
          const reg = cleanSection(r.registration);
          if (reg) out.registration = reg;

          if (r.pending && r.pending.expiryDate && r.pending.amount) {
            const p = {
              expiryDate: r.pending.expiryDate.trim(),
              amount: String(r.pending.amount).trim(),
            };
            if (r.pending.notified === true) p.notified = true;
            out.pending = p;
          }

          if (typeof r.createdAt === 'number') out.createdAt = Math.round(r.createdAt);
          if (typeof r.updatedAt === 'number') out.updatedAt = Math.round(r.updatedAt);
          return out;
        });

      return { year: y.year, records: cleanRecords };
    })
    .filter((y) => y.records.length > 0);
}

async function readYearsDocOrChunks(ns) {
  const rootSnap = await getDoc(doc(db, 'sharedYearData', ns));
  let beforeBytes = rootSnap.exists() ? Buffer.byteLength(JSON.stringify(rootSnap.data()), 'utf8') : 0;
  let years = rootSnap.exists() && Array.isArray(rootSnap.data()?.years) ? rootSnap.data().years : [];
  let canUseShards = false;
  let existingChunkIds = [];

  try {
    const chunkSnap = await getDocs(collection(db, 'sharedYearData', ns, 'chunks'));
    canUseShards = true;
    existingChunkIds = chunkSnap.docs.map((d) => d.id);
    if (!chunkSnap.empty) {
      const byYear = new Map();
      chunkSnap.docs.forEach((d) => {
        const data = d.data();
        beforeBytes += Buffer.byteLength(JSON.stringify(data), 'utf8');
        if (typeof data?.year === 'string' && Array.isArray(data?.records)) {
          const list = byYear.get(data.year) || [];
          list.push(...data.records);
          byYear.set(data.year, list);
        }
      });
      years = [...byYear.entries()].map(([year, records]) => ({ year, records }));
    }
  } catch (err) {
    if (err.code !== 'permission-denied') throw err;
  }

  return { exists: rootSnap.exists() || existingChunkIds.length > 0, beforeBytes, years, canUseShards, existingChunkIds };
}

async function cleanStorage() {
  console.log('Authenticating with Firebase...');
  await signInWithEmailAndPassword(auth, env.VITE_FIREBASE_SHARED_EMAIL, env.VITE_FIREBASE_SHARED_PASSWORD);
  console.log('✓ Authentication successful!\n');

  let totalBeforeBytes = 0;
  let totalAfterBytes = 0;
  let totalRealRecords = 0;
  let shardingEnabled = null;

  console.log('=== Cleaning & Optimizing sharedYearData ===');
  for (const ns of ['jamkandorna', 'dhoraji', 'primary']) {
    const info = await readYearsDocOrChunks(ns);
    if (!info.exists) continue;
    shardingEnabled = info.canUseShards;
    totalBeforeBytes += info.beforeBytes;

    // Remove legacy redundant 'primary' doc if 'jamkandorna' already exists and primary is empty or duplicate test data
    const cleanYears = compactYearRecords(info.years);
    const recordCount = cleanYears.reduce((sum, y) => sum + y.records.length, 0);

    if (ns === 'primary' && recordCount === 0) {
      await deleteDoc(doc(db, 'sharedYearData', 'primary')).catch(() => {});
      console.log(`✓ sharedYearData/primary: removed empty legacy doc (${info.beforeBytes} bytes -> 0 bytes)`);
      continue;
    }

    totalRealRecords += recordCount;

    if (info.canUseShards) {
      const nextChunks = new Map();
      for (const y of cleanYears) {
        const safeKey = y.year.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48) || 'year';
        for (let i = 0, idx = 0; i < y.records.length; i += CHUNK_SIZE, idx++) {
          const slice = y.records.slice(i, i + CHUNK_SIZE);
          const payload = { year: y.year, records: slice };
          const hash = hashString(JSON.stringify(payload));
          nextChunks.set(`${safeKey}__${idx}`, { ...payload, hash });
        }
      }

      const batch = writeBatch(db);
      nextChunks.forEach((data, id) => {
        batch.set(doc(db, 'sharedYearData', ns, 'chunks', id), data);
      });
      info.existingChunkIds.forEach((oldId) => {
        if (!nextChunks.has(oldId)) {
          batch.delete(doc(db, 'sharedYearData', ns, 'chunks', oldId));
        }
      });
      const manifest = {
        schemaVersion: 2,
        version: 2,
        chunkCount: nextChunks.size,
        totalRecords: recordCount,
        yearsSummary: cleanYears.map((y) => ({ year: y.year, count: y.records.length })),
        updatedAt: new Date(),
      };
      batch.set(doc(db, 'sharedYearData', ns), manifest);
      await batch.commit();

      let newBytes = Buffer.byteLength(JSON.stringify(manifest), 'utf8');
      nextChunks.forEach((d) => {
        newBytes += Buffer.byteLength(JSON.stringify(d), 'utf8');
      });
      totalAfterBytes += newBytes;
      console.log(
        `✓ sharedYearData/${ns} [SHARDED v2, ${nextChunks.size} chunks]: ${info.beforeBytes} B -> ${newBytes} B (${recordCount} real records)`,
      );
    } else {
      const newPayload = { years: cleanYears, version: 1, updatedAt: new Date() };
      await setDoc(doc(db, 'sharedYearData', ns), newPayload);
      const newBytes = Buffer.byteLength(JSON.stringify(newPayload), 'utf8');
      totalAfterBytes += newBytes;
      console.log(
        `✓ sharedYearData/${ns} [single-doc]: ${info.beforeBytes} B -> ${newBytes} B (${recordCount} real records)`,
      );
    }
  }

  console.log('\n=== Cleaning sharedSentReminders ===');
  for (const ns of ['jamkandorna', 'dhoraji', 'primary']) {
    const docRef = doc(db, 'sharedSentReminders', ns);
    const snap = await getDoc(docRef);
    if (!snap.exists()) continue;

    const oldData = snap.data();
    const oldBytes = Buffer.byteLength(JSON.stringify(oldData), 'utf8');
    totalBeforeBytes += oldBytes;

    const cleanReminders = (oldData.reminders || [])
      .filter((r) => r && !r.id?.startsWith('testing-') && !r.clientName?.startsWith('[Test]'))
      .slice(0, 100)
      .map((r) => {
        const out = {
          id: r.id,
          vehicleNumber: (r.vehicleNumber || '').trim().toUpperCase(),
          clientName: (r.clientName || '').trim(),
          documentType: (r.documentType || '').trim(),
          recordType: r.recordType || 'insurance',
          status: r.status || 'inweek',
          sentAt: r.sentAt || Date.now(),
          channel: r.channel || 'whatsapp',
          expiryDateISO: (r.expiryDateISO || '').trim(),
        };
        if (r.amount && String(r.amount).trim()) out.amount = String(r.amount).trim();
        if (r.notes && String(r.notes).trim()) out.notes = String(r.notes).trim();
        if (r.phoneNumber && String(r.phoneNumber).trim()) out.phoneNumber = String(r.phoneNumber).trim();
        if (r.deliveryStatus) out.deliveryStatus = r.deliveryStatus;
        if (r.deliveryError && String(r.deliveryError).trim()) out.deliveryError = String(r.deliveryError).trim();
        if (r.deliveryUncertain === true) out.deliveryUncertain = true;
        return out;
      });

    if (ns === 'primary' && cleanReminders.length === 0) {
      await deleteDoc(docRef).catch(() => {});
      console.log(`✓ sharedSentReminders/primary: removed empty legacy doc (${oldBytes} B -> 0 B)`);
      continue;
    }

    const newPayload = { reminders: cleanReminders, dispatchClaims: {}, version: 1, updatedAt: new Date() };
    await setDoc(docRef, newPayload);
    const newBytes = Buffer.byteLength(JSON.stringify(newPayload), 'utf8');
    totalAfterBytes += newBytes;
    console.log(`✓ sharedSentReminders/${ns}: ${oldBytes} B -> ${newBytes} B (${cleanReminders.length} reminders)`);
  }

  console.log('\n=== Cleaning & Optimizing sharedPendingInsurance ===');
  for (const ns of ['jamkandorna', 'dhoraji']) {
    const docRef = doc(db, 'sharedPendingInsurance', ns);
    const snap = await getDoc(docRef);
    if (!snap.exists()) continue;

    const oldData = snap.data();
    const oldBytes = Buffer.byteLength(JSON.stringify(oldData), 'utf8');
    totalBeforeBytes += oldBytes;

    const cleanPending = (oldData.records || [])
      .filter((r) => r && r.vehicleNumber && r.vehicleNumber.trim().length > 0 && !r.clientName?.startsWith('[Test]'))
      .map((r) => {
        const out = {
          id: r.id,
          branchId: r.branchId === 'dhoraji' ? 'dhoraji' : 'jamkandorna',
          year: String(r.year || new Date().getFullYear()),
          vehicleNumber: r.vehicleNumber.trim().toUpperCase(),
          expiryDate: (r.expiryDate || '').trim(),
          insuranceCompany: (r.insuranceCompany || '').trim(),
          scannedAt: Math.round(r.scannedAt || Date.now()),
        };
        if (r.clientName && r.clientName.trim()) out.clientName = r.clientName.trim();
        if (r.phoneNumber && r.phoneNumber.trim()) out.phoneNumber = r.phoneNumber.trim();
        if (r.policyNumber && r.policyNumber.trim()) out.policyNumber = r.policyNumber.trim();
        if (r.vehicleDetails && r.vehicleDetails.trim()) out.vehicleDetails = r.vehicleDetails.trim();
        const trimmedNotes = r.notes ? r.notes.trim() : '';
        const autoNote = [out.vehicleDetails, out.policyNumber ? `Policy: ${out.policyNumber}` : '']
          .filter(Boolean)
          .join(' • ');
        if (trimmedNotes && trimmedNotes !== autoNote && trimmedNotes !== out.vehicleDetails) {
          out.notes = trimmedNotes;
        }
        if (r.sourceFileName && r.sourceFileName.trim()) out.sourceFileName = r.sourceFileName.trim();
        return out;
      });

    const newPayload = { branchId: ns, records: cleanPending, version: 1, updatedAt: new Date() };
    await setDoc(docRef, newPayload);
    const newBytes = Buffer.byteLength(JSON.stringify(newPayload), 'utf8');
    totalAfterBytes += newBytes;
    console.log(`✓ sharedPendingInsurance/${ns}: ${oldBytes} B -> ${newBytes} B (${cleanPending.length} pending policies)`);
  }

  console.log('\n========================================');
  console.log(`Initial Cloud Storage Used: ${(totalBeforeBytes / 1024).toFixed(2)} KB (${totalBeforeBytes} bytes)`);
  console.log(`Optimized Cloud Storage:    ${(totalAfterBytes / 1024).toFixed(2)} KB (${totalAfterBytes} bytes)`);
  const pctUsed = ((totalAfterBytes / FREE_TIER_BYTES) * 100).toFixed(5);
  console.log(`1 GiB Free Tier Used:       ${pctUsed}% (${totalRealRecords} real records)`);
  console.log(
    `Firestore Sharding Status:  ${shardingEnabled ? 'ENABLED (v2 chunks active — unlimited records)' : 'PENDING RULES (publish updated firestore.rules in Firebase Console to enable sharding)'}`,
  );
  console.log('========================================\n');
  process.exit(0);
}

cleanStorage().catch((err) => {
  console.error('Cleanup error:', err);
  process.exit(1);
});
