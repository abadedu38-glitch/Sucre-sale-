import { initializeApp } from "firebase/app";
import { getFirestore, collection, getDocs, query } from "firebase/firestore";
import { getAuth, signInAnonymously } from "firebase/auth";

const firebaseConfig = {
  apiKey: "AIzaSyAHeQs07eC5ciuBjaQggdsrG5GMsXr2bNw",
  authDomain: "sucre-sale-2ae0f.firebaseapp.com",
  projectId: "sucre-sale-2ae0f",
  storageBucket: "sucre-sale-2ae0f.firebasestorage.app",
  messagingSenderId: "140184597797",
  appId: "1:140184597797:web:5dacd50f2b958cb0bd16cc"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

async function findSupermaxi() {
  console.log("Starting...");
  try {
    const user = await signInAnonymously(auth);
    console.log("Logged in anonymously:", user.user.uid);
  } catch (e) {
    console.log("Anon login failed:", e.message);
  }
  
  const purchasesRef = collection(db, "purchases");
  console.log("Fetching purchases...");
  const snap = await getDocs(purchasesRef);
  console.log("Total purchases found:", snap.size);
  
  snap.forEach(doc => {
    const data = doc.data();
    if (data.supplier && data.supplier.toLowerCase().includes("supermaxi")) {
      console.log("\n======================");
      console.log("Found Supermaxi Order!");
      console.log("Doc ID:", doc.id);
      console.log("Supplier:", data.supplier);
      console.log("Status:", data.status);
      console.log("Date:", data.date || data.createdAt);
      console.log("Items count:", data.items ? data.items.length : 0);
      
      if (data.items) {
        data.items.forEach(item => {
          console.log(` - Item: ${item.name} | Ordered: ${item.orderedQty} | addedAt: ${item.addedAt} | createdByName: ${item.createdByName || item.createdByRole}`);
        });
      }
    }
  });
  
  console.log("Done");
}

findSupermaxi().then(() => process.exit(0)).catch(e => { console.error(e); process.exit(1); });
