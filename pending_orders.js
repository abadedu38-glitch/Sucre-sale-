import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const purchasesRef = db.collection("purchases");
  const pending = await purchasesRef.where("status", "==", "Pendiente").get();
  console.log(`Found ${pending.size} pending orders.\n`);
  pending.forEach(doc => {
     const data = doc.data();
     console.log(`Doc ID: ${doc.id} | Supplier: '${data.supplier}' | Items: ${data.items ? data.items.length : 0}`);
     if (data.items) {
         data.items.forEach(i => console.log(`   - ${i.name}`));
     }
  });
}
run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
