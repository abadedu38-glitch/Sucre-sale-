import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const logsRef = db.collection("logs");
  const snap = await logsRef.get();
  console.log("Total logs:", snap.size);
  snap.forEach(doc => {
    console.log(doc.id, doc.data());
  });
}
run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
