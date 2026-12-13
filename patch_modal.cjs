const fs = require('fs');
let code = fs.readFileSync('src/components/PasteShoppingListModal.jsx', 'utf8');

const handleForceCode = `
  const handleForceNewItem = (itemId) => {
    const updatedItems = parsedData.items.map(item => {
      if (item.id === itemId) {
        return {
          ...item,
          status: "not_found",
          ingredientId: null,
          match: null,
          matches: [],
          name: item.rawProductName,
          isAmbiguous: false,
          finalSupplier: item.writtenSupplier || "SIN PROVEEDOR"
        };
      }
      return item;
    });

    const targetItem = updatedItems.find(i => i.id === itemId);
    const prefilledSupplier = (targetItem.writtenSupplier || "").trim().toUpperCase();
    
    setMissingAssignments(prev => ({
      ...prev,
      [itemId]: {
        supplier: prefilledSupplier || (existingSuppliers.length > 0 ? existingSuppliers[0] : "MERCADO"),
        customSupplier: "",
        unit: targetItem.unit || targetItem.rawUnit || "u",
      }
    }));

    recalculateGroups(updatedItems);
    setStep(2);
  };
`;

code = code.replace(
  'const handleUpdateItem = (itemId, updates) => {',
  handleForceCode + '\n  const handleUpdateItem = (itemId, updates) => {'
);

code = code.replace(
  'const newItem = { ...item, ...updates };',
  `const newItem = { ...item, ...updates };

        if (updates.ingredientId === "__NEW__") {
          setTimeout(() => handleForceNewItem(itemId), 0);
          return item;
        }`
);

code = code.replace(
  '{item.matches.map((m) => (',
  `<option value="__NEW__">➕ Registrar como nuevo insumo...</option>\n                              {item.matches.map((m) => (`
);

code = code.replace(
  '{!item.ingredientId && (',
  `{item.ingredientId && (
                                      <TouchableOpacity onPress={() => handleForceNewItem(item.id)}>
                                        <Text style={{ fontSize: 11, color: '#0038A8', marginTop: 2, textDecorationLine: 'underline' }}>
                                          ¿No es este insumo? Registrar como nuevo
                                        </Text>
                                      </TouchableOpacity>
                                    )}
                                    
                                    {!item.ingredientId && (`
);

fs.writeFileSync('src/components/PasteShoppingListModal.jsx', code);
console.log("Patched!");
