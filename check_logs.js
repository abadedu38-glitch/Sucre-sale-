import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const d = new Date();
  d.setDate(d.getDate() - 2); // Look back 2 days
  
  const purchasesRef = db.collection("purchases");
  
  // Is there any collection that tracks edits?
  const collections = await db.listCollections();
  console.log("Collections:", collections.map(c => c.id).join(", "));
}
run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
