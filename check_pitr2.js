import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const targetDate = new Date("2026-09-14T01:50:00Z"); // before overwrite
  console.log("Target read time:", targetDate);
  
  // Try using query or transaction
  try {
    const snap = await db.collection("purchases").where("id", "==", "PO-1789249136723").get();
    console.log("Without readTime size:", snap.size);
    // There is no query.get({ readTime }) ??
  } catch (e) {
    console.log(e);
  }
}
run().then(() => process.exit(0));
