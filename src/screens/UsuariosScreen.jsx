import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  FlatList,
  Modal,
  Platform,
} from "react-native-web";
import { Users, UserPlus, Shield, Check, Trash2, Mail, Lock, User } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import AppModal from "../components/AppModal";

export default function UsuariosScreen() {
  const { usersList, register, role, deleteUser } = useAuth();
  const [users, setUsers] = React.useState(usersList || []);
  
  React.useEffect(() => {
    setUsers(usersList || []);
  }, [usersList]);

  const [modalVisible, setModalVisible] = useState(false);
  const [deleteModalUser, setDeleteModalUser] = useState(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
    const [selectedRole, setSelectedRole] = useState("staff");
  const [selectedAreas, setSelectedAreas] = useState([]);
  const [loading, setLoading] = useState(false);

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

  const isAdminOrSuper = role === "admin" || role === "super_admin";

  const toggleArea = (area) => {
    if (selectedAreas.includes(area)) {
      setSelectedAreas(selectedAreas.filter(a => a !== area));
    } else {
      setSelectedAreas([...selectedAreas, area]);
    }
  };

  const handleCreateUser = async () => {
    if (!email.trim() || !password || !name.trim()) {
      showAlert("Campos requeridos", "Por favor completa el nombre, correo y contraseña.", "warning");
      return;
    }

    setLoading(true);
    try {
      await register(email.trim(), password, selectedRole, name.trim(), selectedAreas);
      showAlert("Usuario Creado", `El usuario ${name} (${email}) ha sido registrado exitosamente.`, "success");
      setEmail("");
      setName("");
      setPassword("");
            setSelectedRole("staff");
      setSelectedAreas([]);
      setModalVisible(false);
    } catch (error) {
      showAlert("Error al registrar", error.message || "No se pudo registrar el usuario.", "danger");
    } finally {
      setLoading(false);
    }
  };

  const confirmDeleteUser = async () => {
    if (deleteModalUser) {
      setLoading(true);
      try {
        await deleteUser(deleteModalUser.id);
        setUsers(prev => prev.filter(u => u.id !== deleteModalUser.id));
        setDeleteModalUser(null);
        showAlert("Éxito", "Usuario eliminado de Firebase y Auth correctamente.", "success");
      } catch (err) {
        showAlert("Error", err.message || "No se pudo eliminar el usuario", "danger");
      } finally {
        setLoading(false);
      }
    }
  };

  const renderUserItem = ({ item }) => {
    const isSuperAdmin = item.role === "super_admin";
    
    return (
      <View style={styles.userCard}>
        <View style={styles.userAvatar}>
          <Text style={styles.avatarText}>{item.name ? item.name.charAt(0).toUpperCase() : "U"}</Text>
        </View>

        <View style={styles.userInfo}>
          <Text style={styles.userName}>{item.name || item.email.split("@")[0]}</Text>
          <Text style={styles.userEmail}>{item.email}</Text>
          {item.role === 'staff' && item.areas && item.areas.length > 0 && (
             <Text style={styles.userAreas}>Áreas: {item.areas.join(", ")}</Text>
          )}
        </View>

        <View style={[
          styles.roleBadge,
          isSuperAdmin
            ? { backgroundColor: "#e0f2fe", borderColor: "#0284c7" }
            : item.role === "admin"
            ? { backgroundColor: "#e0f2fe", borderColor: "#0284c7" }
            : item.role === "bodega"
            ? { backgroundColor: "#fdf4ff", borderColor: "#d946ef" }
            : { backgroundColor: "#f1f5f9", borderColor: "#cbd5e1" }
        ]}>
          <Text style={[
            styles.roleText,
            isSuperAdmin
              ? { color: "#0369a1" }
              : item.role === "admin"
              ? { color: "#0369a1" }
              : item.role === "bodega"
              ? { color: "#a21caf" }
              : { color: "#475569" }
          ]}>
            {isSuperAdmin ? "Administrador" : item.role === "admin" ? "Administrador" : item.role === "bodega" ? "Bodega" : "Personal"}
          </Text>
        </View>

        {isAdminOrSuper && !isSuperAdmin && (
          <TouchableOpacity 
            style={styles.deleteBtn}
            onPress={() => setDeleteModalUser(item)}
          >
            <Trash2 size={18} color="#ef4444" />
          </TouchableOpacity>
        )}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Gestión de Usuarios</Text>
          <Text style={styles.headerSubtitle}>
            Administra los accesos y roles del sistema Sucré Salé.
          </Text>
        </View>

        {isAdminOrSuper && (
          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => setModalVisible(true)}
          >
            <UserPlus size={18} color="#fff" style={{ marginRight: 6 }} />
            <Text style={styles.addBtnText}>Nuevo Usuario</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Users List */}
      <FlatList
        data={users}
        keyExtractor={(item) => item.id}
        renderItem={renderUserItem}
        contentContainerStyle={styles.listContainer}
        showsVerticalScrollIndicator={false}
      />

      {/* Modal Agregar Usuario */}
      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Registrar Nuevo Usuario</Text>
            <Text style={styles.modalSubtitle}>
              Crea una cuenta para un integrante del equipo. No requiere confirmación de email.
            </Text>

            {/* Form Fields */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>Nombre completo</Text>
              <View style={styles.inputBox}>
                <User size={16} color="#64748b" style={styles.fieldIcon} />
                <TextInput
                  style={styles.textInput}
                  placeholder="Ej. Carlos Pérez"
                  value={name}
                  onChangeText={setName}
                />
              </View>
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Correo electrónico</Text>
              <View style={styles.inputBox}>
                <Mail size={16} color="#64748b" style={styles.fieldIcon} />
                <TextInput
                  style={styles.textInput}
                  placeholder="carlos@sucresale.com"
                  value={email}
                  onChangeText={setEmail}
                  keyboardType="email-address"
                  autoCapitalize="none"
                />
              </View>
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Contraseña</Text>
              <View style={styles.inputBox}>
                <Lock size={16} color="#64748b" style={styles.fieldIcon} />
                <TextInput
                  style={styles.textInput}
                  placeholder="Mínimo 6 caracteres"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />
              </View>
            </View>

            <View style={styles.formGroup}>
              <Text style={styles.label}>Rol de usuario</Text>
              <View style={styles.rolePickerRow}>
                <TouchableOpacity
                  style={[
                    styles.roleOption,
                    selectedRole === "staff" && styles.roleOptionActive,
                  ]}
                  onPress={() => setSelectedRole("staff")}
                >
                  <Text
                    style={[
                      styles.roleOptionText,
                      selectedRole === "staff" && styles.roleOptionTextActive,
                    ]}
                  >
                    Personal (Staff)
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.roleOption,
                    selectedRole === "admin" && styles.roleOptionActive,
                  ]}
                  onPress={() => setSelectedRole("admin")}
                >
                  <Text
                    style={[
                      styles.roleOptionText,
                      selectedRole === "admin" && styles.roleOptionTextActive,
                    ]}
                  >
                    Administrador
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.roleOption,
                    selectedRole === "bodega" && styles.roleOptionActive,
                  ]}
                  onPress={() => setSelectedRole("bodega")}
                >
                  <Text
                    style={[
                      styles.roleOptionText,
                      selectedRole === "bodega" && styles.roleOptionTextActive,
                    ]}
                  >
                    Bodega
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {selectedRole === "staff" && (
              <View style={styles.formGroup}>
                <Text style={styles.label}>Áreas asignadas</Text>
                <View style={styles.areasRow}>
                  {["Cocina", "Barra", "Salón"].map(area => {
                    const isSelected = selectedAreas.includes(area);
                    return (
                      <TouchableOpacity 
                        key={area}
                        style={[styles.areaCheckbox, isSelected && styles.areaCheckboxSelected]}
                        onPress={() => toggleArea(area)}
                      >
                        {isSelected && <Check size={14} color="#0038A8" style={{ marginRight: 4 }} />}
                        <Text style={[styles.areaCheckboxText, isSelected && styles.areaCheckboxTextSelected]}>{area}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>
            )}

            {/* Modal Actions */}
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.saveBtn, loading && { opacity: 0.7 }]}
                onPress={handleCreateUser}
                disabled={loading}
              >
                <Text style={styles.saveBtnText}>
                  {loading ? "Creando..." : "Guardar Usuario"}
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Modal Confirmar Eliminar Usuario */}
      <Modal
        visible={!!deleteModalUser}
        transparent
        animationType="fade"
        onRequestClose={() => setDeleteModalUser(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Eliminar Usuario</Text>
            <Text style={styles.modalSubtitle}>
              ¿Estás seguro de eliminar a <Text style={{ fontWeight: "bold" }}>{deleteModalUser?.name || deleteModalUser?.email}</Text>? Esta acción eliminará su acceso al sistema.
            </Text>

            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setDeleteModalUser(null)}
              >
                <Text style={styles.cancelBtnText}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.saveBtn, { backgroundColor: "#ef4444" }]}
                onPress={confirmDeleteUser}
              >
                <Text style={styles.saveBtnText}>Eliminar Usuario</Text>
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
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    padding: 20,
    backgroundColor: "#ffffff",
    borderBottomWidth: 1,
    borderBottomColor: "#e2e8f0",
    flexDirection: "row",
    alignItems: "center",
    minWidth: "30%",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#1e293b",
  },
  headerSubtitle: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 2,
  },
  addBtn: {
    backgroundColor: "#0038A8",
    flexDirection: "row",
    alignItems: "center",
    minWidth: "30%",
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  addBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 14,
  },
  listContainer: {
    padding: 20,
    gap: 12,
  },
  userCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    minWidth: "30%",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
  },
  userAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: "#0038A8",
    alignItems: "center",
    minWidth: "30%",
    justifyContent: "center",
    marginRight: 14,
  },
  avatarText: {
    color: "#ffffff",
    fontWeight: "bold",
    fontSize: 18,
  },
  userInfo: {
    flex: 1,
  },
  userName: {
    fontSize: 16,
    fontWeight: "bold",
    color: "#1e293b",
  },
  userEmail: {
    fontSize: 13,
    color: "#64748b",
    marginTop: 2,
  },
  userAreas: {
    fontSize: 12,
    color: "#0038A8",
    marginTop: 4,
    fontWeight: "500",
  },
  roleBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 20,
    borderWidth: 1,
  },
  roleText: {
    fontSize: 12,
    fontWeight: "bold",
  },
  deleteBtn: {
    padding: 8,
    marginLeft: 10,
    borderRadius: 8,
    backgroundColor: "#fef2f2",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.6)",
    justifyContent: "center",
    alignItems: "center",
    minWidth: "30%",
    padding: 20,
  },
  modalContent: {
    backgroundColor: "#ffffff",
    borderRadius: 20,
    padding: 24,
    width: "100%",
    maxWidth: 460,
    borderWidth: 1,
    borderColor: "#e2e8f0",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "bold",
    color: "#0038A8",
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    color: "#64748b",
    marginBottom: 20,
  },
  formGroup: {
    marginBottom: 16,
  },
  label: {
    fontSize: 13,
    fontWeight: "600",
    color: "#334155",
    marginBottom: 6,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: "30%",
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  fieldIcon: {
    marginRight: 8,
  },
  textInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: 14,
    color: "#1e293b",
    outlineStyle: "none",
  },
  rolePickerRow: {
    flexDirection: "row",
    gap: 10,
    flexWrap: "wrap",
  },
  roleOption: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    alignItems: "center",
    minWidth: "30%",
    backgroundColor: "#f8fafc",
  },
  roleOptionActive: {
    backgroundColor: "#0038A8",
    borderColor: "#0038A8",
  },
  roleOptionText: {
    fontSize: 13,
    fontWeight: "600",
    color: "#475569",
  },
  roleOptionTextActive: {
    color: "#ffffff",
  },
  areasRow: {
    flexDirection: "row",
    gap: 8,
    flexWrap: "wrap",
  },
  areaCheckbox: {
    flexDirection: "row",
    alignItems: "center",
    minWidth: "30%",
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#cbd5e1",
    backgroundColor: "#f8fafc",
  },
  areaCheckboxSelected: {
    borderColor: "#0038A8",
    backgroundColor: "#eff6ff",
  },
  areaCheckboxText: {
    fontSize: 13,
    color: "#475569",
    fontWeight: "500",
  },
  areaCheckboxTextSelected: {
    color: "#0038A8",
    fontWeight: "600",
  },
  modalActions: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 12,
    marginTop: 24,
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#cbd5e1",
  },
  cancelBtnText: {
    color: "#64748b",
    fontWeight: "600",
  },
  saveBtn: {
    backgroundColor: "#0038A8",
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 10,
  },
  saveBtnText: {
    color: "#ffffff",
    fontWeight: "bold",
  },
});
