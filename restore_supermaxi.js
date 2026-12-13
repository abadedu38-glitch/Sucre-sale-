import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import https from "https";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const app = initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function getAccessToken() {
  const credential = app.options.credential;
  const token = await credential.getAccessToken();
  return token.access_token;
}

function parseRestValue(val) {
  if (val.stringValue !== undefined) return val.stringValue;
  if (val.integerValue !== undefined) return Number(val.integerValue);
  if (val.doubleValue !== undefined) return Number(val.doubleValue);
  if (val.booleanValue !== undefined) return val.booleanValue;
  if (val.mapValue) {
    const res = {};
    for (const k in val.mapValue.fields) {
      res[k] = parseRestValue(val.mapValue.fields[k]);
    }
    return res;
  }
  if (val.arrayValue) {
    return (val.arrayValue.values || []).map(parseRestValue);
  }
  return null;
}

async function fetchHistoricalItems() {
  const token = await getAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/sucre-sale-2ae0f/databases/(default)/documents/purchases/PO-1789249136723?readTime=2026-09-14T01:50:00Z`;
  
  return new Promise((resolve, reject) => {
    const options = {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      }
    };

    const req = https.request(url, options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const doc = JSON.parse(data);
          const items = parseRestValue({ arrayValue: doc.fields.items.arrayValue });
          resolve(items);
        } catch (e) {
          reject(e);
        }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

async function run() {
  console.log("1. Fetching historical items via PITR...");
  const historicalItems = await fetchHistoricalItems();
  console.log(`-> Retrieved ${historicalItems.length} historical items.\n`);

  const docId = "PO-1789249136723";
  const docRef = db.collection("purchases").doc(docId);
  
  console.log("2. Verifying current document state & starting transaction...");
  
  let addedItemsCount = 0;

  await db.runTransaction(async (transaction) => {
    const freshDoc = await transaction.get(docRef);
    if (!freshDoc.exists) {
      throw new Error("Document does not exist.");
    }
    
    if (freshDoc.id !== docId) {
      throw new Error("Document ID mismatch.");
    }

    const currentData = freshDoc.data();
    const currentItems = currentData.items || [];
    
    console.log(`-> Current items count: ${currentItems.length}`);
    if (currentItems.length !== 5) {
      throw new Error(`Expected exactly 5 current items, found ${currentItems.length}. STOPPING.`);
    }
    
    console.log("-> Current items verified. Preserving them intact.");

    const currentIds = new Set(currentItems.map(i => i.id));
    const itemsToAdd = [];
    
    for (const hItem of historicalItems) {
      if (!currentIds.has(hItem.id)) {
        itemsToAdd.push(hItem);
      } else {
        console.log(`   [SKIP] Historical item ${hItem.name} already exists (duplicate).`);
      }
    }
    
    addedItemsCount = itemsToAdd.length;
    console.log(`-> Appending ${addedItemsCount} unique historical items...`);
    
    const mergedItems = [...currentItems, ...itemsToAdd];
    
    transaction.update(docRef, { items: mergedItems });
  });

  console.log("\n3. Transaction committed successfully.");
  
  console.log("\n4. Verifying post-transaction document...");
  const finalDoc = await docRef.get();
  const finalItems = finalDoc.data().items || [];
  
  console.log(`-> Final items count in Firestore: ${finalItems.length}`);
  if (finalItems.length !== 15) {
    console.warn(`WARNING: Expected 15 items, found ${finalItems.length}`);
  }
  
  console.log("\n--- FINAL ITEM LIST ---");
  finalItems.forEach((item, index) => {
    console.log(`${index + 1}. ${item.name} | Qty: ${item.orderedQty} ${item.unit} | ID: ${item.id} | AddedAt: ${item.addedAt || 'N/A'}`);
  });
  
}

run().then(() => process.exit(0)).catch(e => {
  console.error("\n[ERROR] Process aborted:");
  console.error(e.message);
  process.exit(1);
});
