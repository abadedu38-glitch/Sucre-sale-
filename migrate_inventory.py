import re

with open('src/context/InventoryContext.jsx', 'r', encoding='utf-8') as f:
    content = f.read()

# 1. Imports
content = content.replace(
    'import { supabase } from "../lib/supabase.js";',
    'import { db } from "../lib/firebase.js";\nimport { collection, doc, setDoc, deleteDoc, onSnapshot, writeBatch, getDocs } from "firebase/firestore";'
)

# 2. Replace fetchInitialData and the useEffect below it (lines 126 to 329 approximately)
# We will use regex to find fetchInitialData up to the end of the useEffect
pattern = re.compile(r'const fetchInitialData = async \(\) => \{.*?\n  \}, \[\]\);', re.DOTALL)

firebase_sync_code = """
  const autoMigrate = async (collectionName, localData) => {
    try {
      const colRef = collection(db, collectionName);
      const snap = await getDocs(colRef);
      if (snap.empty && localData && localData.length > 0) {
        console.log(`Auto-migrating ${collectionName} to Firestore...`);
        const batch = writeBatch(db);
        let count = 0;
        localData.forEach(item => {
          if (item && item.id) {
            batch.set(doc(db, collectionName, String(item.id)), item);
            count++;
          }
        });
        if (count > 0) await batch.commit();
      }
    } catch (e) {
      console.error(`Migration error for ${collectionName}:`, e);
    }
  };

  useEffect(() => {
    let unsubs = [];
    const initFirebase = async () => {
      // Check and migrate
      await autoMigrate("inventory", inventory);
      await autoMigrate("recipes", recipes);
      await autoMigrate("purchases", purchases);
      await autoMigrate("production", production);
      await autoMigrate("sales", sales);
      await autoMigrate("history", history);

      // Listeners
      unsubs.push(onSnapshot(collection(db, "inventory"), (snap) => {
        if (!snap.empty) {
          setInventory(snap.docs.map(d => d.data()));
        }
      }));

      unsubs.push(onSnapshot(collection(db, "recipes"), (snap) => {
        if (!snap.empty) {
          setRecipes(snap.docs.map(d => d.data()));
        }
      }));

      unsubs.push(onSnapshot(collection(db, "purchases"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.date) - new Date(a.date));
          setPurchases(data);
        }
      }));

      unsubs.push(onSnapshot(collection(db, "production"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.date) - new Date(a.date));
          setProduction(data);
        }
      }));

      unsubs.push(onSnapshot(collection(db, "sales"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));
          setSales(data);
        }
      }));

      unsubs.push(onSnapshot(collection(db, "history"), (snap) => {
        if (!snap.empty) {
          const data = snap.docs.map(d => d.data());
          data.sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp));
          setHistory(data);
        }
      }));

      setIsLoaded(true);
    };

    initFirebase();
    return () => unsubs.forEach(u => u());
  }, []);
"""

content = pattern.sub(firebase_sync_code.strip(), content)

with open('src/context/InventoryContext.jsx', 'w', encoding='utf-8') as f:
    f.write(content)
