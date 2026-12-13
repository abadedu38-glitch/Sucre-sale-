import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const ref = db.collection("purchases").doc("PO-1788988365151");
  const doc = await ref.get();
  console.log(JSON.stringify(doc.data(), null, 2));
}
run().then(() => process.exit(0));
