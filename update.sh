#!/bin/bash
awk '
/const itemsByRole = item.items.reduce/ {
  print "    // Agrupar items por área (Cocina o Barra)"
  print "    const itemsByRole = item.items.reduce((acc, i) => {"
  print "      let effectiveArea = i.area;"
  print "      "
  print "      if (!effectiveArea) {"
  print "        if (i.createdByName || i.createdByRole) {"
  print "          effectiveArea = getCorrectRole(i.createdByName, i.createdByRole);"
  print "        } else {"
  print "          // Si el ítem está totalmente huérfano, fallback temporal a cocina"
  print "          effectiveArea = \"cocina\";"
  print "        }"
  print "      }"
  print "      "
  print "      if (effectiveArea !== \"barra\" && effectiveArea !== \"cocina\") {"
  print "        effectiveArea = \"cocina\";"
  print "      }"
  print "      "
  print "      if (!acc[effectiveArea]) acc[effectiveArea] = [];"
  print "      acc[effectiveArea].push(i);"
  print "      return acc;"
  print "    }, {});"
  skip = 1
  next
}
skip && /    }, {});/ {
  skip = 0
  next
}
skip { next }
{ print }
' src/screens/PurchasesScreen.jsx > src/screens/PurchasesScreen.jsx.new
mv src/screens/PurchasesScreen.jsx.new src/screens/PurchasesScreen.jsx
