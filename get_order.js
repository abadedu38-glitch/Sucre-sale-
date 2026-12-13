import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const ref = db.collection("purchases").doc("PO-1789249136723");
  const doc = await ref.get();
  console.log(JSON.stringify(doc.data(), null, 2));
}
run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
