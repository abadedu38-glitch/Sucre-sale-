import { initializeApp, cert } from "firebase-admin/app";
import https from "https";

const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
const app = initializeApp({ credential: cert(serviceAccount) });

async function getAccessToken() {
  const credential = app.options.credential;
  const token = await credential.getAccessToken();
  return token.access_token;
}

async function run() {
  const token = await getAccessToken();
  const url = `https://firestore.googleapis.com/v1/projects/sucre-sale-2ae0f/databases/(default)/documents/purchases/PO-1789249136723?readTime=2026-09-14T01:50:00Z`;
  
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
      const doc = JSON.parse(data);
      console.log(`Document Update Time (from PITR): ${doc.updateTime}`);
      
      const items = doc.fields.items.arrayValue.values;
      console.log(`Total items recovered: ${items.length}`);
      
      items.forEach((item, index) => {
        const fields = item.mapValue.fields;
        const name = fields.name.stringValue;
        
        let qty = 0;
        if (fields.orderedQty.integerValue) qty = fields.orderedQty.integerValue;
        if (fields.orderedQty.doubleValue) qty = fields.orderedQty.doubleValue;
        
        const unit = fields.unit.stringValue;
        const addedAt = fields.addedAt ? fields.addedAt.stringValue : 'N/A';
        
        console.log(`- ${name} | Qty: ${qty} ${unit} | AddedAt: ${addedAt}`);
      });
    });
  });
  req.on('error', (e) => { console.error(e); });
  req.end();
}

run();
