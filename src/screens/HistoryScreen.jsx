import React, { useState } from "react";
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Modal } from "react-native-web";
import { useInventory } from "../context/InventoryContext";
import { useAuth } from "../context/AuthContext";
import { Trash2 } from "lucide-react";

export default function HistoryScreen() {
  const { history: logs, deleteHistoryLog } = useInventory();
  const { role } = useAuth();
  const [deleteId, setDeleteId] = useState(null);

  const isAdminOrSuper = role === "admin" || role === "super_admin";

  const confirmDelete = () => {
    if (deleteId) {
      deleteHistoryLog(deleteId);
      setDeleteId(null);
    }
  };

  const formatDate = (dateString) => {
    const d = new Date(dateString);
    return d.toLocaleString("es-ES", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const getActionColor = (action) => {
    switch ((action || "").toUpperCase()) {
      case "COMPRA":
        return "#0038A8"; // blue
      case "DEDUCCIÓN":
        return "#ef4444"; // red
      case "AJUSTE":
        return "#f59e0b"; // orange
      case "PRODUCCIÓN INMEDIATA (CONSUMO)":
        return "#0038A8"; // blue
      case "VENTA DE SERVICIO":
        return "#0038A8"; // blue
      default:
        return "#0038A8"; // blue
    }
  };

  const renderLog = ({ item }) => (
    <View style={styles.logCard}>
      <View style={styles.logHeader}>
        <View
          style={[
            styles.actionBadge,
            { backgroundColor: getActionColor(item.action) },
          ]}
        >
          <Text style={styles.actionText}>{(item.action || "").toUpperCase()}</Text>
        </View>
        <View style={styles.headerRight}>
          <Text style={styles.dateText}>{formatDate(item.timestamp)}</Text>
          {isAdminOrSuper && (
            <TouchableOpacity onPress={() => setDeleteId(item.id)} style={styles.deleteBtn}>
              <Trash2 size={16} color="#ef4444" />
            </TouchableOpacity>
          )}
        </View>
      </View>
      <Text style={styles.itemName}>{item.ingredientName}</Text>
      <View style={styles.detailsRow}>
        <Text style={styles.detailLabel}>Cambio: </Text>
        <Text
          style={[
            styles.detailValue,
            { color: (item.change || 0) > 0 ? "#10b981" : "#ef4444" },
          ]}
        >
          {(item.change || 0) > 0 ? "+" : ""}
          {Number(item.change || 0).toFixed(2)} {item.unit}
        </Text>
      </View>
      <View style={styles.detailsRow}>
        <Text style={styles.detailLabel}>Stock Resultante: </Text>
        <Text style={styles.detailValue}>
          {Number(item.newStock || 0).toFixed(2)} {item.unit}
        </Text>
      </View>
      <View style={styles.footerRow}>
        <Text style={styles.userText}>Usuario: {item.user_name || item.user}</Text>
        {item.details && <Text style={styles.obsText}>{item.details}</Text>}
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Historial y Auditoría</Text>
        <Text style={styles.headerSubtitle}>
          Registro de todos los movimientos de inventario.
        </Text>
      </View>
      <FlatList
        data={[...(logs || [])].reverse()} // Mostrar más recientes primero
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          <Text style={styles.emptyText}>No hay movimientos registrados.</Text>
        }
        renderItem={renderLog}
      />

      {/* Confirmation Modal */}
      <Modal
        visible={!!deleteId}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteId(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Confirmar eliminación</Text>
            <Text style={styles.modalText}>
              ¿Estás seguro de eliminar este registro del historial? Esta acción no se puede deshacer.
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setDeleteId(null)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmDeleteBtn}
                onPress={confirmDelete}
              >
                <Text style={styles.confirmDeleteBtnText}>Eliminar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#f8fafc" },
  header: {
    padding: 20,
    backgroundColor: "#fff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 4,
  },
  headerSubtitle: { fontSize: 13, color: "#64748b", lineHeight: 18 },
  listContainer: { padding: 16, paddingBottom: 40 },
  emptyText: {
    textAlign: "center",
    color: "#64748b",
    marginTop: 40,
    fontSize: 15,
  },
  logCard: {
    backgroundColor: "#fff",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    elevation: 1,
    shadowColor: "#000",
    shadowOpacity: 0.05,
    shadowOffset: { width: 0, height: 1 },
    shadowRadius: 2,
  },
  logHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
  },
  deleteBtn: {
    marginLeft: 12,
    padding: 4,
  },
  actionBadge: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: 6 },
  actionText: { color: "#fff", fontSize: 10, fontWeight: "bold" },
  dateText: { fontSize: 12, color: "#64748b", fontWeight: "500" },
  itemName: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#1e293b",
    marginBottom: 8,
  },
  detailsRow: { flexDirection: "row", marginBottom: 4 },
  detailLabel: { fontSize: 13, color: "#475569", fontWeight: "500" },
  detailValue: { fontSize: 13, fontWeight: "bold", color: "#1e293b" },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  userText: { fontSize: 12, color: "#94a3b8", fontStyle: "italic" },
  obsText: {
    fontSize: 12,
    color: "#64748b",
    flex: 1,
    textAlign: "right",
    marginLeft: 10,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
  },
  modalContent: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 24,
    width: "100%",
    maxWidth: 400,
    elevation: 5,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#0f172a",
    marginBottom: 8,
  },
  modalText: {
    fontSize: 14,
    color: "#475569",
    marginBottom: 20,
    lineHeight: 20,
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
  },
  cancelBtnText: {
    color: "#475569",
    fontWeight: "600",
    fontSize: 14,
  },
  confirmDeleteBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: "#ef4444",
  },
  confirmDeleteBtnText: {
    color: "#ffffff",
    fontWeight: "600",
    fontSize: 14,
  },
});
