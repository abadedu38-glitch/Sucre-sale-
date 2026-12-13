import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const historyRef = db.collection("history");
  const snap = await historyRef.get();
  
  const actions = new Set();
  snap.forEach(doc => {
     actions.add(doc.data().action);
  });
  console.log("Unique actions in history:", Array.from(actions));
}
run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
