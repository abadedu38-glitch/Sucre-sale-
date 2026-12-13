import { initializeApp, cert } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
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
  // Using 2026-09-14T01:50:00Z as readTime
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
      console.log(data);
    });
  });
  req.on('error', (e) => { console.error(e); });
  req.end();
}

run().then(() => {});
