import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const app = initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const docRef = db.collection("purchases").doc("PO-1789249136723");
  const doc = await docRef.get();
  const items = doc.data().items || [];
  
  console.log(`Total items: ${items.length}\n`);
  items.forEach(item => {
    console.log(`Name: ${item.name}`);
    console.log(` - ID: ${item.id}`);
    console.log(` - createdByRole: ${item.createdByRole || 'N/A'}`);
    console.log(` - createdByName: ${item.createdByName || 'N/A'}`);
    console.log(` - area: ${item.area || 'N/A'}`);
    console.log(` - addedAt: ${item.addedAt || 'N/A'}\n`);
  });
}

run().then(() => process.exit(0)).catch(console.error);
