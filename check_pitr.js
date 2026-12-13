import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const ref = db.collection("purchases").doc("PO-1789249136723");
  
  // Try to read exactly 10 minutes before the overwrite
  const targetDate = new Date("2026-09-14T01:50:00Z");
  
  try {
    // get(options) allows readTime but might only be in @google-cloud/firestore
    // firebase-admin wraps it, so it might work.
    const doc = await ref.get({ readTime: targetDate });
    console.log("SUCCESS! PITR Data:");
    console.log(JSON.stringify(doc.data(), null, 2));
  } catch (e) {
    console.log("Failed to read with readTime. PITR might not be enabled or API unsupported.");
    console.log(e.message);
  }
}
run().then(() => process.exit(0));
