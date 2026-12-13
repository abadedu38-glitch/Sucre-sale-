import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, updateDoc, doc } from "firebase/firestore";
import fs from "fs";

const configPath = './firebase-applet-config.json';
const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
const app = initializeApp(config);
const db = getFirestore(app);

async function repair() {
  console.log("Fetching purchases...");
  const snapshot = await getDocs(collection(db, "purchases"));
  let count = 0;
  for (const d of snapshot.docs) {
    const data = d.data();
    if (data.notes === "Recepción simulada automáticamente") {
      const updatedItems = (data.items || []).map(i => ({
         ...i,
         receivedQty: 0,
         estado: "PENDIENTE",
         diferencia: 0
      }));
      
      await updateDoc(doc(db, "purchases", d.id), {
         status: "Pendiente",
         notes: "",
         items: updatedItems,
         received: false,
         receivedAt: null,
         receivedBy: null,
         receivedByName: null
      });
      count++;
    }
  }
  console.log("Repaired " + count + " simulated orders.");
}

repair().catch(console.error);
