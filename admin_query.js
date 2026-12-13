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
          console.log(` - Item: ${item.name} | OrderedQty: ${item.orderedQty} | addedAt: ${item.addedAt || "N/A"} | createdByName: ${item.createdByName || item.createdByRole || "N/A"}`);
        });
      }
    }
  });

  console.log("\n--- Checking History/Logs ---");
  try {
     const histSnap = await db.collection("history").get();
     console.log(`Found ${histSnap.size} history records.`);
     histSnap.forEach(doc => {
         const hd = doc.data();
         if (JSON.stringify(hd).toLowerCase().includes("supermaxi")) {
             console.log(`History Doc ID: ${doc.id}`);
             console.log(JSON.stringify(hd, null, 2));
         }
     });
  } catch(e) {}
  
  try {
     const logsSnap = await db.collection("logs").get();
     console.log(`Found ${logsSnap.size} logs.`);
     logsSnap.forEach(doc => {
         const hd = doc.data();
         if (JSON.stringify(hd).toLowerCase().includes("supermaxi")) {
             console.log(`Log Doc ID: ${doc.id}`);
             console.log(JSON.stringify(hd, null, 2));
         }
     });
  } catch(e) {}
}

run().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
