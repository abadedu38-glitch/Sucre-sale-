import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const ref = db.collection("carts");
  const snap = await ref.get();
  console.log("Total carts:", snap.size);
  snap.forEach(doc => {
    console.log(doc.id, JSON.stringify(doc.data()));
  });
}
run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
