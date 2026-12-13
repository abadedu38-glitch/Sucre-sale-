import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);

initializeApp({
  credential: cert(serviceAccount)
});

const db = getFirestore();

async function run() {
  const purchasesRef = db.collection("purchases");
  const snap = await purchasesRef.get();
  console.log(`Found ${snap.size} total purchases.\n`);

  snap.forEach(doc => {
    const data = doc.data();
    if (data.supplier && data.supplier.toLowerCase().includes("supermaxi")) {
      console.log("==========================================");
      console.log(`Doc ID: ${doc.id}`);
      console.log(`Supplier: ${data.supplier}`);
      console.log(`Status: ${data.status}`);
      console.log(`Date: ${data.date || data.createdAt}`);
      console.log(`Items count: ${data.items ? data.items.length : 0}`);
      if (data.items) {
        data.items.forEach(item => {
          console.log(` - Item: ${item.name} | OrderedQty: ${item.orderedQty} | addedAt: ${item.addedAt || "N/A"}`);
        });
      }
    }
  });
}

run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
