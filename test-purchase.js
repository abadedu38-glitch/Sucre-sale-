const order = {
  id: `PO-${Date.now()}`,
  supplier: "Provedor",
  date: new Date().toISOString(),
  status: "Pendiente",
  items: [{
    id: "item_123",
    ingredientId: "ing_1",
    name: "Harina",
    orderedQty: 1,
    receivedQty: 0,
    cost: 1.5,
    unit: "kg",
    category: "Secos"
  }],
  notes: "",
  createdBy: "test",
  createdByRole: "cocina",
  createdByName: "Test"
};

const existingOrder = {
  id: "PO-EXISTING",
  supplier: "Provedor",
  date: new Date().toISOString(),
  status: "Pendiente",
  items: [{
    id: "item_000",
    ingredientId: "ing_2",
    name: "Azucar",
    orderedQty: 2,
    receivedQty: 0,
    cost: 1.8,
    unit: "kg",
    category: "Secos"
  }]
};

const nowTime = Date.now();
const newItems = (order.items || []).map((i) => ({
  ...i,
  receivedQty: i.receivedQty || 0,
  cost: i.cost || 0,
  id: i.id || `item_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
  createdByRole: order.createdByRole || "unknown",
  createdByName: order.createdByName || "unknown",
  addedAt: new Date().toISOString(),
}));
const markedExistingItems = (existingOrder.items || []).map(i => {
   const itemTime = i.addedAt ? new Date(i.addedAt).getTime() : new Date(existingOrder.date || nowTime).getTime();
   const isOlderThan24h = (nowTime - itemTime) > 24 * 60 * 60 * 1000;
   return {
     ...i,
     isPreviousPending: isOlderThan24h && ((i.receivedQty || 0) < (i.orderedQty || 1)) ? true : (i.isPreviousPending || false),
   };
});
const updatedItems = [...markedExistingItems, ...newItems];

console.log(JSON.stringify({
  items: updatedItems,
  date: new Date().toISOString()
}));
