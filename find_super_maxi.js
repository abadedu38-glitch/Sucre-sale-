import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const purchasesRef = db.collection("purchases");
  const snap = await purchasesRef.get();
  snap.forEach(doc => {
    const data = doc.data();
    if (data.supplier && data.supplier.toLowerCase().replace(/\s/g, '').includes("supermaxi")) {
      console.log(`Doc ID: ${doc.id} | Supplier: '${data.supplier}'`);
    }
  });
}
run().then(() => process.exit(0));
