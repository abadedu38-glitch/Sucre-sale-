import React from "react";
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
} from "react-native";

export default function AppModal({
  visible,
  title,
  message,
  type = "info", // "success" | "danger" | "warning" | "info"
  confirmText = "Aceptar",
  cancelText,
  onConfirm,
  onCancel,
  missingIngredients,
  actionText,
  onAction,
}) {
  if (!visible) return null;

  const getTypeColors = () => {
    switch (type) {
      case "success":
        return { bg: "#ecfdf5", border: "#10b981", icon: "✓", color: "#047857" };
      case "danger":
        return { bg: "#fef2f2", border: "#ef4444", icon: "✕", color: "#b91c1c" };
      case "warning":
        return { bg: "#fffbeb", border: "#f59e0b", icon: "!", color: "#b45309" };
      default:
        return { bg: "#eff6ff", border: "#0038A8", icon: "i", color: "#0038A8" };
    }
  };

  const theme = getTypeColors();

  return (
    <Modal visible={visible} transparent animationType="fade">
      <View style={styles.overlay}>
        <View style={styles.container}>
          <View style={[styles.headerIcon, { backgroundColor: theme.bg, borderColor: theme.border }]}>
            <Text style={[styles.iconText, { color: theme.color }]}>{theme.icon}</Text>
          </View>

          {title ? <Text style={styles.title}>{title}</Text> : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}

          {missingIngredients && missingIngredients.length > 0 && (
            <View style={styles.ingredientsBox}>
              <Text style={styles.ingredientsTitle}>Detalle de Insumos Faltantes:</Text>
              <ScrollView style={{ maxHeight: 150 }} showsVerticalScrollIndicator={true}>
                {missingIngredients.map((ing, idx) => (
                  <View key={idx} style={styles.ingredientRow}>
                    <Text style={styles.ingredientDot}>•</Text>
                    <Text style={styles.ingredientText}>
                      <Text style={{ fontWeight: "bold" }}>{ing.ingredientName || ing.name}</Text>: faltan{" "}
                      {typeof ing.missingAmount === "number" ? ing.missingAmount.toFixed(2) : ing.missingAmount}{" "}
                      {ing.currentStockUnit || ing.unit}
                    </Text>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          <View style={styles.actionsRow}>
            {cancelText && (
              <TouchableOpacity
                style={[styles.btn, styles.cancelBtn]}
                onPress={onCancel || onConfirm}
              >
                <Text style={styles.cancelBtnText}>{cancelText}</Text>
              </TouchableOpacity>
            )}

            {actionText && onAction && (
              <TouchableOpacity
                style={[styles.btn, styles.actionBtn]}
                onPress={onAction}
              >
                <Text style={styles.actionBtnText}>{actionText}</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={[styles.btn, { backgroundColor: theme.border }]}
              onPress={onConfirm}
            >
              <Text style={styles.confirmBtnText}>{confirmText}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 20,
    zIndex: 9999,
  },
  container: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 24,
    width: "100%",
    maxWidth: 440,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.25,
    shadowRadius: 15,
    elevation: 10,
  },
  headerIcon: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 2,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  iconText: {
    fontSize: 24,
    fontWeight: "bold",
  },
  title: {
    fontSize: 18,
    fontWeight: "bold",
    color: "#0f172a",
    textAlign: "center",
    marginBottom: 8,
  },
  message: {
    fontSize: 14,
    color: "#475569",
    textAlign: "center",
    lineHeight: 20,
    marginBottom: 16,
  },
  ingredientsBox: {
    width: "100%",
    backgroundColor: "#f8fafc",
    borderColor: "#e2e8f0",
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 20,
  },
  ingredientsTitle: {
    fontSize: 13,
    fontWeight: "700",
    color: "#334155",
    marginBottom: 8,
  },
  ingredientRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 6,
  },
  ingredientDot: {
    fontSize: 14,
    color: "#ef4444",
    marginRight: 6,
    fontWeight: "bold",
  },
  ingredientText: {
    fontSize: 13,
    color: "#334155",
    flex: 1,
  },
  actionsRow: {
    flexDirection: "row",
    gap: 10,
    width: "100%",
    justifyContent: "flex-end",
    marginTop: 8,
  },
  btn: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  confirmBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 14,
  },
  cancelBtn: {
    backgroundColor: "#f1f5f9",
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  cancelBtnText: {
    color: "#475569",
    fontWeight: "600",
    fontSize: 14,
  },
  actionBtn: {
    backgroundColor: "#0038A8",
  },
  actionBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 14,
  },
});
