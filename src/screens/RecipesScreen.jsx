import React, { useState, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  Modal,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from "react-native";
import { useInventory } from "../context/InventoryContext";
import { useAuth } from "../context/AuthContext";
import { processRecipesExcel } from "../utils/excelImporter";
import { convertQuantity } from "../utils/unitConverter";
import AppModal from "../components/AppModal";

export default function RecipesScreen() {
  const { inventory, recipes, addRecipe, updateRecipe, deleteRecipe, addIngredient } = useInventory();
  const { role } = useAuth();
  const [modalVisible, setModalVisible] = useState(false);
  const [editingRecipeId, setEditingRecipeId] = useState(null);
  const [deleteRecipeId, setDeleteRecipeId] = useState(null);
  const fileInputRef = useRef(null);

  // Modal de feedback de la aplicación
  const [feedbackModal, setFeedbackModal] = useState({
    visible: false,
    title: "",
    message: "",
    type: "info",
    confirmText: "Aceptar",
    cancelText: null,
    onConfirm: null,
    onCancel: null,
  });

  const closeModal = () =>
    setFeedbackModal((prev) => ({ ...prev, visible: false }));

  const showAlert = (title, message, type = "info") => {
    setFeedbackModal({
      visible: true,
      title,
      message,
      type,
      confirmText: "Aceptar",
      onConfirm: closeModal,
    });
  };

  const handleExcelUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      await processRecipesExcel(
        file,
        inventory,
        recipes,
        addIngredient,
        addRecipe,
        updateRecipe
      );
    } catch (err) {
      console.error("Error al subir archivo Excel de fichas:", err);
    } finally {
      if (e.target) {
        e.target.value = "";
      }
      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  };

  // Formulario Receta
  const [recipeName, setRecipeName] = useState("");
  const [recipeCategory, setRecipeCategory] = useState("");
  const [yields, setYields] = useState("1");
  const [yieldUnit, setYieldUnit] = useState("u");
  const [ingredients, setIngredients] = useState([]);

  // Formulario Agregar Ingrediente a Receta
  const [selectedIngId, setSelectedIngId] = useState("");
  const [ingAmount, setIngAmount] = useState("");
  const [ingUnit, setIngUnit] = useState("g");

  const handleOpenNewModal = () => {
    setEditingRecipeId(null);
    resetForm();
    setModalVisible(true);
  };

  const handleOpenEditModal = (recipe) => {
    setEditingRecipeId(recipe.id);
    setRecipeName(recipe.name || "");
    setRecipeCategory(recipe.category || "General");
    setYields(String(recipe.yields || 1));
    setYieldUnit(recipe.yieldUnit || "u");

    const mappedIngredients = (recipe.ingredients || []).map((ing) => {
      const invItem = inventory.find((i) => String(i.id) === String(ing.ingredientId));
      return {
        id: Math.random().toString(),
        ingredientId: ing.ingredientId,
        name: invItem ? invItem.name : (ing.name || "Insumo"),
        amount: Number(ing.amount || 0),
        unit: ing.unit || "g",
        cost: invItem ? (invItem.unitCost || 0) : (ing.cost || 0),
      };
    });

    setIngredients(mappedIngredients);
    setSelectedIngId("");
    setIngAmount("");
    setIngUnit("g");
    setModalVisible(true);
  };

  const handleAddIngredient = () => {
    if (!selectedIngId || !ingAmount || !ingUnit) {
      showAlert("Error", "Seleccione un ingrediente, cantidad y unidad.", "warning");
      return;
    }

    const ing = inventory.find((i) => String(i.id) === String(selectedIngId));
    if (!ing) return;

    if (ingredients.some((i) => i.ingredientId === selectedIngId)) {
      showAlert("Atención", "Este ingrediente ya está en la receta.", "warning");
      return;
    }

    setIngredients([
      ...ingredients,
      {
        id: Math.random().toString(),
        ingredientId: selectedIngId,
        name: ing.name,
        amount: parseFloat(ingAmount),
        unit: ingUnit,
        cost: ing.unitCost || 0,
      },
    ]);

    setSelectedIngId("");
    setIngAmount("");
    setIngUnit("g");
  };

  const handleRemoveIngredient = (id) => {
    setIngredients(ingredients.filter((i) => i.id !== id));
  };

  const handleSaveRecipe = () => {
    if (!recipeName.trim()) {
      showAlert("Error", "Ingrese el nombre del plato / receta.", "warning");
      return;
    }
    if (!ingredients || ingredients.length === 0) {
      showAlert(
        "Error",
        "Debe agregar al menos un ingrediente a la ficha técnica.",
        "warning"
      );
      return;
    }

    const payload = {
      name: recipeName,
      category: recipeCategory || "General",
      yields: parseFloat(yields) || 1,
      yieldUnit,
      ingredients: (ingredients || []).map((i) => ({
        ingredientId: i.ingredientId,
        name: i.name,
        amount: i.amount,
        unit: i.unit,
        cost: i.cost,
      })),
    };

    if (editingRecipeId) {
      updateRecipe(editingRecipeId, payload);
      showAlert("Éxito", "Ficha técnica actualizada correctamente.", "success");
    } else {
      addRecipe(payload);
      showAlert("Éxito", "Ficha técnica guardada correctamente.", "success");
    }

    setModalVisible(false);
    resetForm();
  };

  const resetForm = () => {
    setEditingRecipeId(null);
    setRecipeName("");
    setRecipeCategory("");
    setYields("1");
    setYieldUnit("u");
    setIngredients([]);
    setSelectedIngId("");
    setIngAmount("");
    setIngUnit("g");
  };

  const handleDeleteRecipe = (id) => {
    setDeleteRecipeId(id);
  };

  const confirmDeleteRecipe = () => {
    if (deleteRecipeId) {
      deleteRecipe(deleteRecipeId);
      setDeleteRecipeId(null);
    }
  };

  const calculateIngredientCost = (ing, invItem) => {
    const amount = Number(ing?.amount || 0);
    if (!invItem) return amount * Number(ing?.cost || 0);
    
    const unitCost = Number(invItem?.unitCost || 0);
    if (amount === 0 || unitCost === 0) return 0;

    const recipeUnit = ing?.unit || "u";
    const invUnit = invItem?.unit || "kg";

    if (recipeUnit === invUnit) {
      return amount * unitCost;
    }

    try {
      const convertedAmount = convertQuantity(amount, recipeUnit, invUnit);
      return convertedAmount * unitCost;
    } catch (e) {
      return amount * unitCost;
    }
  };

  const renderRecipe = ({ item }) => {
    let totalBatchCost = 0;
    const ingredientList = item.ingredients || [];

    ingredientList.forEach((ing) => {
      const invItem = inventory.find((i) => String(i.id) === String(ing.ingredientId));
      totalBatchCost += calculateIngredientCost(ing, invItem);
    });

    const yieldNum = parseFloat(item.yields) || 1;
    const costPerPortion = totalBatchCost / yieldNum;

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.8}
        onPress={() => handleOpenEditModal(item)}
      >
        <View style={styles.cardHeader}>
          <Text style={styles.recipeName}>{item.name}</Text>
          <TouchableOpacity
            onPress={(e) => {
              e.stopPropagation();
              handleDeleteRecipe(item.id);
            }}
            style={styles.deleteBtn}
          >
            <Text style={styles.deleteBtnText}>Eliminar</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.recipeSub}>
          {item.category || "General"} • Rinde: {item.yields || 1} {item.yieldUnit || "u"}
        </Text>

        {role === 'super_admin' && (
          <View style={styles.costSummaryRow}>
            <View style={styles.costBadge}>
              <Text style={styles.costBadgeLabel}>Costo Batch</Text>
              <Text style={styles.costBadgeValue}>
                ${totalBatchCost.toLocaleString("es-CL", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </Text>
            </View>
            <View style={styles.costBadge}>
              <Text style={styles.costBadgeLabel}>Costo / Porción</Text>
              <Text style={styles.costBadgeValue}>
                ${costPerPortion.toLocaleString("es-CL", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
              </Text>
            </View>
          </View>
        )}

        <View style={styles.ingredientsBox}>
          <Text style={styles.ingredientsTitle}>
            Ingredientes de la Ficha ({ingredientList.length}):
          </Text>
          {ingredientList.length === 0 ? (
            <Text style={styles.noIngredientsText}>Sin ingredientes vinculados. Toca para agregar.</Text>
          ) : (
            ingredientList.map((ing, idx) => {
              const invItem = inventory.find((i) => String(i.id) === String(ing.ingredientId));
              const ingName = invItem ? invItem.name : (ing.name || "Insumo");
              const lineCost = calculateIngredientCost(ing, invItem);
              return (
                <View key={`${ing.ingredientId || 'ing'}-${idx}`} style={styles.ingredientRow}>
                  <Text style={styles.ingredientName}>
                    • {ingName}
                  </Text>
                  <View style={styles.ingredientRightGroup}>
                    <Text style={styles.ingredientAmount}>
                      {ing.amount} {ing.unit}
                    </Text>
                    <Text style={styles.ingredientCostText}>
                      (${lineCost.toLocaleString("es-CL", { minimumFractionDigits: 0, maximumFractionDigits: 2 })})
                    </Text>
                  </View>
                </View>
              );
            })
          )}
        </View>

        <Text style={styles.clickToEditHint}>✏️ Toca para ver o editar esta ficha</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerActionBar}>
        <label
          style={{
            flex: 1,
            minWidth: 200,
            backgroundColor: "#1e293b",
            paddingTop: 12,
            paddingBottom: 12,
            paddingLeft: 16,
            paddingRight: 16,
            borderRadius: 10,
            alignItems: "center",
            justifyContent: "center",
            cursor: "pointer",
            display: "flex",
            userSelect: "none",
          }}
        >
          <span style={{ color: "#ffffff", fontWeight: "bold", fontSize: 13, textAlign: "center" }}>
            📥 Importar Excel Fichas
          </span>
          <input
            type="file"
            ref={fileInputRef}
            accept=".xlsx, .xls, .csv"
            style={{ display: "none" }}
            onChange={handleExcelUpload}
          />
        </label>
        <TouchableOpacity
          style={styles.newBtn}
          onPress={handleOpenNewModal}
        >
          <Text style={styles.newBtnText}>+ Nueva Ficha</Text>
        </TouchableOpacity>
      </View>

      <FlatList
        data={recipes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            No hay fichas técnicas configuradas.
          </Text>
        }
        renderItem={renderRecipe}
      />

      <TouchableOpacity
        style={styles.fab}
        onPress={handleOpenNewModal}
      >
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>

      {/* MODAL: FICHA TÉCNICA (NUEVA O EDITAR) */}
      <Modal visible={modalVisible} animationType="slide" transparent={true}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalOverlay}
        >
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingRecipeId ? "Editar Ficha Técnica" : "Nueva Ficha Técnica"}
              </Text>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              style={styles.scrollArea}
            >
              <Text style={styles.label}>Nombre del Plato / Receta</Text>
              <TextInput
                style={styles.input}
                value={recipeName}
                onChangeText={setRecipeName}
                placeholder="Ej. Hamburguesa Clásica"
              />

              <View style={styles.row}>
                <View style={styles.flex1}>
                  <Text style={styles.label}>Categoría</Text>
                  <TextInput
                    style={styles.input}
                    value={recipeCategory}
                    onChangeText={setRecipeCategory}
                    placeholder="Ej. Platos Fuertes"
                  />
                </View>
                <View style={styles.spacer} />
                <View style={styles.flex1}>
                  <Text style={styles.label}>Rendimiento</Text>
                  <View style={styles.row}>
                    <TextInput
                      style={[
                        styles.input,
                        {
                          flex: 1,
                          borderTopRightRadius: 0,
                          borderBottomRightRadius: 0,
                        },
                      ]}
                      keyboardType="numeric"
                      value={yields}
                      onChangeText={setYields}
                    />
                    <TextInput
                      style={[
                        styles.input,
                        {
                          width: 60,
                          borderTopLeftRadius: 0,
                          borderBottomLeftRadius: 0,
                          borderLeftWidth: 0,
                          backgroundColor: "#f1f5f9",
                        },
                      ]}
                      value={yieldUnit}
                      onChangeText={setYieldUnit}
                      placeholder="u"
                    />
                  </View>
                </View>
              </View>

              <View style={styles.divider} />

              <Text style={styles.sectionTitle}>
                Estructura de Ingredientes
              </Text>

              <View style={styles.addIngredientBox}>
                <Text style={styles.subLabel}>
                  Seleccionar Insumo del Inventario:
                </Text>
                <FlatList
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  data={inventory}
                  keyExtractor={(i) => i.id}
                  renderItem={({ item }) => (
                    <TouchableOpacity
                      style={[
                        styles.chip,
                        selectedIngId === item.id && styles.chipSelected,
                      ]}
                      onPress={() => setSelectedIngId(item.id)}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          selectedIngId === item.id && styles.chipTextSelected,
                        ]}
                      >
                        {item.name}
                      </Text>
                    </TouchableOpacity>
                  )}
                  contentContainerStyle={{ gap: 8, paddingBottom: 12 }}
                />

                <View style={styles.row}>
                  <View style={styles.flex1}>
                    <Text style={styles.subLabel}>Cantidad a Usar:</Text>
                    <TextInput
                      style={styles.inputWhite}
                      keyboardType="numeric"
                      value={ingAmount}
                      onChangeText={setIngAmount}
                      placeholder="0.00"
                    />
                  </View>
                  <View style={styles.spacer} />
                  <View style={styles.flex1}>
                    <Text style={styles.subLabel}>Unidad (ej: g, ml, u):</Text>
                    <TextInput
                      style={styles.inputWhite}
                      value={ingUnit}
                      onChangeText={setIngUnit}
                      placeholder="g"
                      autoCapitalize="none"
                    />
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.addBtnSmall}
                  onPress={handleAddIngredient}
                >
                  <Text style={styles.addBtnSmallText}>+ Vincular Insumo</Text>
                </TouchableOpacity>
              </View>

              {ingredients.length > 0 && (
                <View style={styles.ingredientsList}>
                  <Text style={styles.label}>Insumos Vinculados ({ingredients.length}):</Text>
                  {ingredients.map((ing) => (
                    <View key={ing.id} style={styles.ingredientListItem}>
                      <Text style={styles.ingredientListText}>
                        • {ing.amount} {ing.unit} de {ing.name}
                      </Text>
                      <TouchableOpacity
                        onPress={() => handleRemoveIngredient(ing.id)}
                      >
                        <Text style={styles.removeText}>Quitar</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}
            </ScrollView>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => {
                  setModalVisible(false);
                  resetForm();
                }}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={handleSaveRecipe}
              >
                <Text style={styles.saveBtnText}>
                  {editingRecipeId ? "Actualizar Receta" : "Guardar Receta"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* MODAL: CONFIRMAR ELIMINAR RECETA */}
      <Modal visible={!!deleteRecipeId} animationType="fade" transparent={true}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { maxWidth: 400 }]}>
            <Text style={[styles.modalTitle, { color: "#dc2626", marginBottom: 12 }]}>Eliminar Ficha Técnica</Text>
            <Text style={{ fontSize: 14, color: "#475569", marginBottom: 20 }}>
              ¿Está seguro de eliminar esta ficha técnica? Esta acción no se puede deshacer.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setDeleteRecipeId(null)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: "#dc2626" }]}
                onPress={confirmDeleteRecipe}
              >
                <Text style={styles.saveBtnText}>Eliminar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <AppModal
        visible={feedbackModal.visible}
        title={feedbackModal.title}
        message={feedbackModal.message}
        type={feedbackModal.type}
        confirmText={feedbackModal.confirmText}
        cancelText={feedbackModal.cancelText}
        onConfirm={feedbackModal.onConfirm || closeModal}
        onCancel={feedbackModal.onCancel || closeModal}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  headerActionBar: {
    flexDirection: "row",
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 4,
    flexWrap: "wrap",
  },
  importBtn: {
    flex: 1,
    minWidth: 200,
    backgroundColor: "#1e293b",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  importBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  newBtn: {
    backgroundColor: "#0038A8",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  newBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 13,
  },
  listContainer: { padding: 16, paddingBottom: 100 },
  emptyText: {
    textAlign: "center",
    color: "#64748b",
    marginTop: 40,
    fontSize: 15,
  },
  card: {
    backgroundColor: "#fff",
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    elevation: 2,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 2 },
    shadowRadius: 6,
    borderWidth: 1,
    borderColor: "#f1f5f9",
  },
  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  recipeName: { fontSize: 18, fontWeight: "bold", color: "#1e293b", flex: 1 },
  deleteBtn: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: "#fee2e2",
    borderRadius: 8,
  },
  deleteBtnText: { color: "#ef4444", fontSize: 12, fontWeight: "bold" },
  recipeSub: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 12,
    fontWeight: "500",
  },
  costSummaryRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 12,
  },
  costBadge: {
    flex: 1,
    backgroundColor: "#f8fafc",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  costBadgeLabel: {
    fontSize: 10,
    color: "#64748b",
    fontWeight: "600",
    textTransform: "uppercase",
  },
  costBadgeValue: {
    fontSize: 13,
    fontWeight: "bold",
    color: "#0f172a",
  },
  ingredientsBox: { backgroundColor: "#f1f5f9", padding: 12, borderRadius: 12 },
  ingredientsTitle: {
    fontSize: 12,
    fontWeight: "700",
    color: "#334155",
    marginBottom: 8,
  },
  noIngredientsText: {
    fontSize: 12,
    color: "#94a3b8",
    fontStyle: "italic",
  },
  ingredientRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 3,
  },
  ingredientName: { fontSize: 13, color: "#475569", fontWeight: "500", flex: 1 },
  ingredientRightGroup: { flexDirection: "row", alignItems: "center", gap: 6 },
  ingredientAmount: { fontSize: 13, fontWeight: "700", color: "#1e293b" },
  ingredientCostText: { fontSize: 11, fontWeight: "600", color: "#059669" },
  clickToEditHint: {
    fontSize: 11,
    color: "#0038A8",
    fontWeight: "600",
    marginTop: 10,
    textAlign: "right",
  },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#0038A8",
    justifyContent: "center",
    alignItems: "center",
    elevation: 5,
    shadowColor: "#0038A8",
    shadowOpacity: 0.4,
    shadowOffset: { width: 0, height: 4 },
    shadowRadius: 8,
  },
  fabIcon: { fontSize: 32, color: "#fff", lineHeight: 36, marginTop: -2 },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalContent: {
    backgroundColor: "#fff",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: "90%",
  },
  modalHeader: { marginBottom: 20 },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1e293b",
    textAlign: "center",
  },
  scrollArea: { marginBottom: 16 },
  label: { fontSize: 13, fontWeight: "700", color: "#334155", marginBottom: 8 },
  subLabel: {
    fontSize: 12,
    fontWeight: "600",
    color: "#475569",
    marginBottom: 8,
  },
  input: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    color: "#1e293b",
    marginBottom: 16,
  },
  inputWhite: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1e293b",
    marginBottom: 12,
  },
  row: { flexDirection: "row" },
  flex1: { flex: 1 },
  spacer: { width: 12 },
  divider: { height: 1, backgroundColor: "#e2e8f0", marginVertical: 16 },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 12,
  },
  addIngredientBox: {
    backgroundColor: "#f1f5f9",
    padding: 16,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    marginBottom: 16,
  },
  chip: {
    backgroundColor: "#ffffff",
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  chipSelected: { backgroundColor: "#e6f0ff", borderColor: "#0038A8" },
  chipText: { fontSize: 13, color: "#475569", fontWeight: "500" },
  chipTextSelected: { color: "#0038A8", fontWeight: "700" },
  addBtnSmall: {
    backgroundColor: "#334155",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  addBtnSmallText: { color: "#ffffff", fontWeight: "bold", fontSize: 13 },
  ingredientsList: {
    backgroundColor: "#f8fafc",
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  ingredientListItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  ingredientListText: { fontSize: 13, color: "#1e293b", fontWeight: "500" },
  removeText: { color: "#ef4444", fontSize: 12, fontWeight: "bold" },
  modalActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
  },
  cancelBtnText: { color: "#475569", fontWeight: "bold", fontSize: 15 },
  saveBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#0038A8",
    alignItems: "center",
  },
  saveBtnText: { color: "#ffffff", fontWeight: "bold", fontSize: 15 },
});
