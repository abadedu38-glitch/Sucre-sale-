const fs = require('fs');
const content = fs.readFileSync('src/screens/PurchasesScreen.jsx', 'utf-8');

// 1. Add useRef to React import
let newContent = content.replace(
  /import React, \{ useState, useMemo, useEffect \} from "react";/,
  'import React, { useState, useMemo, useEffect, useRef } from "react";'
);

// 2. Add receptionIdRef to the component
newContent = newContent.replace(
  /const \[receiveModalVisible, setReceiveModalVisible\] = useState\(false\);/,
  'const [receiveModalVisible, setReceiveModalVisible] = useState(false);\n  const receptionIdRef = useRef(null);'
);

// 3. Update openReceiveModal to generate the ID
newContent = newContent.replace(
  /const initialReceiveData = \{\};\n    order\.items\.forEach\(\(item\) => \{/,
  'receptionIdRef.current = `rec_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;\n\n    const initialReceiveData = {};\n    order.items.forEach((item) => {'
);

// 4. Update handleReceiveItems to USE the ref instead of generating a new one
newContent = newContent.replace(
  /const receptionId = `rec_\$\{Date\.now\(\)\}_\$\{Math\.random\(\)\.toString\(36\)\.substring\(2, 6\)\}`;/,
  'const receptionId = receptionIdRef.current;'
);

fs.writeFileSync('src/screens/PurchasesScreen.jsx', newContent);
