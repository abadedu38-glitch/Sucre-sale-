import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const app = initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function run() {
  const docRef = db.collection("purchases").doc("PO-1789249136723");
  const doc = await docRef.get();
  console.log(doc.data().createdByRole);
  console.log(doc.data().createdByName);
}

run().then(() => process.exit(0)).catch(console.error);
